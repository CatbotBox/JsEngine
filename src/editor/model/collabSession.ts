import type {Entity} from "../../engine/core";
import {COLLAB_PROTOCOL_VERSION, isCollabFieldOperation} from "../project/collabProtocol";
import type {
    CollabAllocatedMessage,
    CollabMember,
    CollabMemberId,
    CollabOperation,
    CollabPresence,
    CollabRecordId,
    CollabRecordRef,
    CollabReplayUnknownMessage,
    CollabServerMessage,
    CollabStampedOperation,
    CollabStampedSavedMessage,
} from "../project/collabProtocol";
import type {CollabChannel, CollabChannelOpener} from "../project/collabChannels";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import {applyOperation, InverseCapture} from "./collabOperations";
import type {CollabWorld} from "./collabOperations";
import {CollabRecords} from "./collabRecords";
import {CollabRequester} from "./collabRequester";
import type {OwnOperationSink} from "./collabRequester";
import type {EditorWorkspace} from "./editorWorkspace";
import type {EditorRequester} from "./undoStack";
import type {WorkspaceCollaboration} from "./workspaceCollaboration";

export interface CollabSessionOptions {
    readonly open: CollabChannelOpener;
    readonly name: string | null;
}

interface PendingOperation {
    readonly opId: number;
    readonly path: string;
    readonly op: CollabOperation;
    inverse: readonly CollabOperation[];
    detached: boolean;
}

interface AwaitedReplay {
    readonly version: ProjectFileVersion;
    attempts: number;
}

interface IdBlock {
    next: CollabRecordId;
    readonly end: CollabRecordId;
}

interface RecreatedRecord {
    readonly path: string;
    readonly recordId: CollabRecordId;
    readonly handle: Entity;
}

const Route = {
    World: "world",
    Backlog: "backlog",
    Replayed: "replayed",
    Elsewhere: "elsewhere",
} as const;

type Route = typeof Route[keyof typeof Route];

const PreviewPolicy = {
    HoldDuringPreview: "holdDuringPreview",
    ApplyDuringPreview: "applyDuringPreview",
} as const;

type PreviewPolicy = typeof PreviewPolicy[keyof typeof PreviewPolicy];

export const SETTLE_TIMEOUT_MS = 5000;
export const ALLOCATION_TIMEOUT_MS = 10_000;
export const REPLAY_RETRY_DELAY_MS = 250;
export const REPLAY_ATTEMPTS = 8;
export const RECORD_ID_BLOCK = 32;
export const MAX_PRESENCE_SELECTION = 64;
export const SAVE_NOTICE_WAIT_MS = 1000;
export const LEFT_SESSION = "Left the collaboration session";
export const ALLOCATION_FAILED = "The collaboration session did not reserve record ids for the new entities; try again";

const NO_MEMBERS: readonly CollabMember[] = [];
const NO_INVERSE: readonly CollabOperation[] = [];
const FIRST_ID = 1;
const NO_SEQ = 0;
const ALONE = 1;
const NAME_FIELD = "@name";
const ENABLED_FIELD = "@enabled";
const FIELD_SEPARATOR = ".";

function fieldKey(path: string, target: CollabRecordId, field: string): string {
    return JSON.stringify([path, target, field]);
}

function writtenFieldKeys(pending: readonly PendingOperation[]): Set<string> {
    const keys = new Set<string>();
    for (const {path, op} of pending) {
        if (op.kind === "setFields") for (const edit of op.edits) keys.add(fieldKey(path, edit.target, edit.typeName + FIELD_SEPARATOR + edit.key));
        else if (op.kind === "rename") keys.add(fieldKey(path, op.target, NAME_FIELD));
        else if (op.kind === "setEnabled") keys.add(fieldKey(path, op.target, ENABLED_FIELD));
    }
    return keys;
}

function withoutFieldKeys(path: string, op: CollabOperation, written: ReadonlySet<string>): CollabOperation | undefined {
    switch (op.kind) {
        case "setFields":
            return {kind: "setFields", edits: op.edits.filter(edit => !written.has(fieldKey(path, edit.target, edit.typeName + FIELD_SEPARATOR + edit.key)))};
        case "rename":
            return written.has(fieldKey(path, op.target, NAME_FIELD)) ? undefined : op;
        case "setEnabled":
            return written.has(fieldKey(path, op.target, ENABLED_FIELD)) ? undefined : op;
        default:
            return op;
    }
}

export class CollabSession implements WorkspaceCollaboration, OwnOperationSink {
    public readonly requester: CollabRequester;
    public members: readonly CollabMember[] = NO_MEMBERS;
    public selfIdOrNone: CollabMemberId | undefined;
    private readonly records: CollabRecords;
    private readonly world: CollabWorld;
    private readonly channel: CollabChannel;
    private readonly pending: PendingOperation[] = [];
    private readonly inbox: CollabServerMessage[] = [];
    private readonly awaiting = new Map<string, AwaitedReplay>();
    private readonly backlog = new Map<string, CollabStampedOperation[]>();
    private readonly lastAppliedSeqs = new Map<string, number>();
    private readonly savedVersions = new Map<string, ProjectFileVersion>();
    private readonly idBlocks = new Map<string, IdBlock>();
    private readonly allocations = new Map<number, (reply: CollabAllocatedMessage | undefined) => void>();
    private readonly arrivalWaiters = new Set<() => void>();
    private readonly noticedUnshared = new Set<string>();
    private readonly droppedBy = new Map<CollabMemberId, number>();
    private readonly stopListening: readonly (() => void)[];
    private readonly connection: Promise<boolean>;
    private resolveConnection: (connected: boolean) => void = () => undefined;
    private connected = false;
    private ended = false;
    private refusal: string | undefined;
    private drainScheduled = false;
    private settledCleanly = false;
    private nextOpId = FIRST_ID;
    private nextRequestId = FIRST_ID;
    private lastSeq = NO_SEQ;
    private sentPresence = "";

    public constructor(private readonly workspace: EditorWorkspace, options: CollabSessionOptions) {
        const raw: EditorRequester = {request: request => workspace.session.client.request(request)};
        this.records = new CollabRecords(raw);
        this.world = {raw, records: this.records, entityShapes: typeName => workspace.entityValueShapes(typeName)};
        this.requester = new CollabRequester(this.world, this);
        this.connection = new Promise(resolve => this.resolveConnection = resolve);
        this.channel = options.open({received: message => this.received(message), closed: reason => this.channelClosed(reason)});
        this.channel.send({type: "join", version: COLLAB_PROTOCOL_VERSION, name: options.name});
        const presenceChanged = (): void => this.sendPresence();
        this.stopListening = [workspace.on("selection", presenceChanged), workspace.on("document", presenceChanged), workspace.on("entities", presenceChanged)];
    }

    public get relaying(): boolean {
        return this.connected && !this.ended && this.workspace.mode === "edit";
    }

    public get idle(): boolean {
        return this.pending.length === 0 && this.inbox.length === 0 && this.awaiting.size === 0 && !this.drainScheduled;
    }

    public whenConnected(): Promise<boolean> {
        return this.connection;
    }

    public selectorsOf(path: string, recordId: CollabRecordId): readonly CollabMember[] {
        return this.members.filter(member => member.id !== this.selfIdOrNone && member.selection.some(ref => ref.path === path && ref.recordId === recordId));
    }

    public detach(): void {
        if (this.ended) return;
        this.end();
        this.channel.close();
    }

    public sessionReplaced(): void {
        this.records.invalidate();
    }

    public editingResumed(): void {
        this.scheduleDrain();
    }

    public sceneLoaded(path: string, version: ProjectFileVersion): void {
        if (this.ended) return;
        for (const pending of this.pending) {
            if (pending.path !== path) continue;
            pending.detached = true;
            pending.inverse = NO_INVERSE;
        }
        this.backlog.delete(path);
        this.lastAppliedSeqs.delete(path);
        this.awaiting.set(path, {version, attempts: 0});
        this.records.invalidate();
        this.channel.send({type: "opened", path, version});
    }

    public async settle(): Promise<boolean> {
        this.settledCleanly = false;
        if (!this.connected || this.ended) return false;
        const deadline = Date.now() + SETTLE_TIMEOUT_MS;
        for (;;) {
            await this.processInbox(PreviewPolicy.ApplyDuringPreview);
            if (this.pending.length === 0) return this.settledCleanly = true;
            const remainingMs = deadline - Date.now();
            if (this.ended || remainingMs <= 0) return false;
            await this.nextArrival(remainingMs);
        }
    }

    public sceneSaved(path: string): void {
        const settled = this.settledCleanly;
        this.settledCleanly = false;
        const version = this.workspace.fileVersions.of(path);
        if (!settled || !this.connected || this.ended || version === undefined) return;
        this.channel.send({type: "saved", path, version, throughSeq: this.lastSeq});
    }

    public async awaitSaveNotice(path: string, version: ProjectFileVersion): Promise<void> {
        if (!this.connected || this.ended || this.members.length <= ALONE) return;
        const deadline = Date.now() + SAVE_NOTICE_WAIT_MS;
        for (;;) {
            await this.processInbox(PreviewPolicy.ApplyDuringPreview);
            const remainingMs = deadline - Date.now();
            if (this.savedVersions.get(path) === version || this.ended || remainingMs <= 0) return;
            await this.nextArrival(remainingMs);
        }
    }

    public async documentsRestored(): Promise<void> {
        if (this.ended || this.backlog.size === 0) return;
        await this.records.refresh();
        for (const [path, ops] of [...this.backlog]) {
            if (this.records.isLoaded(path)) {
                this.backlog.delete(path);
                await this.applyInOrder(ops);
            } else if (this.workspace.scenes.tabs.tabHolding(path) === undefined) {
                this.backlog.delete(path);
            }
        }
        this.reportDropped();
    }

    public async allocateRecordIds(path: string, count: number): Promise<CollabRecordId[]> {
        const ids: CollabRecordId[] = [];
        const held = this.idBlocks.get(path);
        while (held !== undefined && ids.length < count && held.next < held.end) ids.push(held.next++);
        if (ids.length === count) return ids;
        await this.records.ensure();
        const reply = await this.requestAllocation(path, Math.max(count - ids.length, RECORD_ID_BLOCK), this.records.highestRecordId(path));
        if (reply === undefined) throw new Error(ALLOCATION_FAILED);
        const block: IdBlock = {next: reply.first, end: reply.first + reply.count};
        this.idBlocks.set(path, block);
        while (ids.length < count && block.next < block.end) ids.push(block.next++);
        if (ids.length < count) throw new Error(ALLOCATION_FAILED);
        return ids;
    }

    public sent(path: string, op: CollabOperation, inverse: readonly CollabOperation[]): void {
        if (this.ended) return;
        const opId = this.nextOpId++;
        this.pending.push({opId, path, op, inverse, detached: false});
        this.channel.send({type: "op", opId, path, op});
    }

    public notShared(what: string): void {
        if (this.noticedUnshared.has(what)) return;
        this.noticedUnshared.add(what);
        this.workspace.notice("warn", `${what} are not shared with collaborators yet; they stay in this editor until you save`);
    }

    private requestAllocation(path: string, count: number, floor: number): Promise<CollabAllocatedMessage | undefined> {
        if (this.ended) return Promise.resolve(undefined);
        const requestId = this.nextRequestId++;
        return new Promise(resolve => {
            const timer = setTimeout(() => finish(undefined), ALLOCATION_TIMEOUT_MS);
            const finish = (reply: CollabAllocatedMessage | undefined): void => {
                clearTimeout(timer);
                this.allocations.delete(requestId);
                resolve(reply);
            };
            this.allocations.set(requestId, finish);
            this.channel.send({type: "allocate", requestId, path, count, floor});
        });
    }

    private received(message: CollabServerMessage): void {
        if (this.ended) return;
        switch (message.type) {
            case "welcome":
                this.selfIdOrNone = message.memberId;
                this.lastSeq = message.seq;
                this.connected = true;
                this.resolveConnection(true);
                this.sendPresence();
                return;
            case "members":
                this.members = message.members;
                this.workspace.emit("collaborators");
                return;
            case "allocated":
                this.allocations.get(message.requestId)?.(message);
                return;
            case "refused":
                this.refusal = message.reason;
                return;
            default:
                this.inbox.push(message);
                this.wakeArrivals();
                this.scheduleDrain();
        }
    }

    private channelClosed(reason: string): void {
        if (this.ended) return;
        const noticed = this.connected || this.refusal !== undefined;
        this.end();
        if (noticed) this.workspace.notice("warn", `${LEFT_SESSION}: ${this.refusal ?? reason}. Your edits stay in this editor; reopen the project to join again.`);
    }

    private end(): void {
        this.ended = true;
        this.connected = false;
        this.resolveConnection(false);
        for (const stop of this.stopListening) stop();
        for (const finish of [...this.allocations.values()]) finish(undefined);
        this.inbox.length = 0;
        this.pending.length = 0;
        this.wakeArrivals();
        if (this.members.length === 0) return;
        this.members = NO_MEMBERS;
        this.workspace.emit("collaborators");
    }

    private canApply(policy: PreviewPolicy): boolean {
        if (this.ended || this.workspace.closed || this.workspace.mode !== "edit") return false;
        return policy === PreviewPolicy.ApplyDuringPreview || !this.workspace.tweenPreviewing;
    }

    private scheduleDrain(): void {
        if (this.drainScheduled || this.inbox.length === 0 || !this.canApply(PreviewPolicy.HoldDuringPreview)) return;
        this.drainScheduled = true;
        void this.workspace.run(async () => {
            this.drainScheduled = false;
            await this.processInbox(PreviewPolicy.HoldDuringPreview);
        });
    }

    private wakeArrivals(): void {
        for (const wake of [...this.arrivalWaiters]) wake();
        this.arrivalWaiters.clear();
    }

    private nextArrival(timeoutMs: number): Promise<void> {
        return new Promise(resolve => {
            const timer = setTimeout(wake, timeoutMs);
            function wake(): void {
                clearTimeout(timer);
                resolve();
            }
            this.arrivalWaiters.add(wake);
        });
    }

    private isRemoteOperation(message: CollabServerMessage): message is CollabServerMessage & CollabStampedOperation & {readonly type: "op"} {
        return message.type === "op" && message.memberId !== this.selfIdOrNone;
    }

    private async processInbox(policy: PreviewPolicy): Promise<void> {
        while (this.inbox.length > 0 && this.canApply(policy)) {
            const batch = this.inbox.splice(0);
            await this.records.refresh();
            let index = 0;
            while (index < batch.length) {
                const run: CollabStampedOperation[] = [];
                while (index < batch.length) {
                    const message = batch[index];
                    if (!this.isRemoteOperation(message)) break;
                    run.push(message);
                    index++;
                }
                if (run.length > 0) {
                    await this.applyRemote(run);
                    continue;
                }
                await this.process(batch[index++]);
            }
        }
        this.reportDropped();
    }

    private async process(message: CollabServerMessage): Promise<void> {
        switch (message.type) {
            case "op":
                await this.acknowledge(message);
                return;
            case "saved":
                this.lastSeq = Math.max(this.lastSeq, message.seq);
                this.savedVersions.set(message.path, message.version);
                if (message.memberId !== this.selfIdOrNone) await this.savedElsewhere(message);
                return;
            case "replay":
                await this.replayed(message.path, message.ops);
                return;
            case "replayStale":
                this.replayStale(message.path);
                return;
            case "replayUnknown":
                await this.replayUnknown(message);
                return;
            default:
                return;
        }
    }

    private async acknowledge(own: CollabStampedOperation): Promise<void> {
        this.lastSeq = Math.max(this.lastSeq, own.seq);
        const index = this.pending.findIndex(pending => pending.opId === own.opId);
        if (index < 0) {
            await this.applyRemote([own]);
            return;
        }
        const acknowledged = this.pending[index];
        this.pending.splice(0, index + 1);
        if (!acknowledged.detached) this.lastAppliedSeqs.set(own.path, Math.max(this.lastAppliedSeqs.get(own.path) ?? NO_SEQ, own.seq));
        this.wakeArrivals();
    }

    private routeOf(path: string): Route {
        if (this.awaiting.has(path)) return Route.Replayed;
        if (this.records.isLoaded(path)) return Route.World;
        return this.workspace.scenes.tabs.tabHolding(path) === undefined ? Route.Elsewhere : Route.Backlog;
    }

    private async applyRemote(ops: readonly CollabStampedOperation[]): Promise<void> {
        const routed: CollabStampedOperation[] = [];
        for (const op of ops) {
            this.lastSeq = Math.max(this.lastSeq, op.seq);
            const route = this.routeOf(op.path);
            if (route === Route.World) routed.push(op);
            else if (route === Route.Backlog) this.backlogOf(op.path).push(op);
        }
        await this.applyInOrder(routed);
    }

    private backlogOf(path: string): CollabStampedOperation[] {
        let ops = this.backlog.get(path);
        if (ops === undefined) this.backlog.set(path, ops = []);
        return ops;
    }

    private async applyInOrder(ops: readonly CollabStampedOperation[]): Promise<void> {
        if (ops.length === 0) return;
        const live = this.pending.filter(pending => !pending.detached);
        if (live.length === 0) {
            for (const op of ops) await this.applyOne(op, op.op);
            return;
        }
        if (ops.every(op => isCollabFieldOperation(op.op)) && live.every(pending => isCollabFieldOperation(pending.op))) {
            const written = writtenFieldKeys(live);
            for (const op of ops) await this.applyOne(op, withoutFieldKeys(op.path, op.op, written));
            return;
        }
        const recreated = await this.rollBack(live);
        for (const op of ops) await this.applyOne(op, op.op);
        await this.redo(live, recreated);
    }

    private async applyOne(stamped: CollabStampedOperation, opOrNone: CollabOperation | undefined): Promise<void> {
        if (opOrNone !== undefined) {
            const outcome = await applyOperation(this.world, stamped.path, opOrNone, InverseCapture.Skipped);
            if (outcome.droppedEdits > 0) this.droppedBy.set(stamped.memberId, (this.droppedBy.get(stamped.memberId) ?? 0) + outcome.droppedEdits);
        }
        this.lastAppliedSeqs.set(stamped.path, Math.max(this.lastAppliedSeqs.get(stamped.path) ?? NO_SEQ, stamped.seq));
    }

    private async rollBack(live: readonly PendingOperation[]): Promise<RecreatedRecord[]> {
        const recreated: RecreatedRecord[] = [];
        for (const pending of [...live].reverse()) {
            if (pending.op.kind === "instantiate") {
                await this.records.ensure();
                for (const recordId of pending.op.recordIds) {
                    const handle = this.records.entityOf(pending.path, recordId);
                    if (handle !== undefined) recreated.push({path: pending.path, recordId, handle});
                }
            }
            for (const inverse of pending.inverse) await applyOperation(this.world, pending.path, inverse, InverseCapture.Skipped);
        }
        return recreated;
    }

    private async redo(live: readonly PendingOperation[], recreated: readonly RecreatedRecord[]): Promise<void> {
        for (const pending of live) {
            const outcome = await applyOperation(this.world, pending.path, pending.op, InverseCapture.Captured);
            pending.inverse = outcome.inverse;
            if (outcome.droppedEdits > 0 && this.selfIdOrNone !== undefined) this.droppedBy.set(this.selfIdOrNone, (this.droppedBy.get(this.selfIdOrNone) ?? 0) + outcome.droppedEdits);
        }
        if (recreated.length === 0) return;
        await this.records.refresh();
        const remap = new Map<Entity, Entity>();
        for (const {path, recordId, handle} of recreated) {
            const now = this.records.entityOf(path, recordId);
            if (now !== undefined && now !== handle) remap.set(handle, now);
        }
        if (remap.size > 0) this.workspace.entitiesRecreated(remap);
    }

    private async replayed(path: string, ops: readonly CollabStampedOperation[]): Promise<void> {
        if (!this.awaiting.delete(path)) return;
        await this.records.ensure();
        if (this.records.isLoaded(path)) await this.applyInOrder(ops);
    }

    private replayStale(path: string): void {
        if (!this.awaiting.delete(path)) return;
        this.workspace.notice("info", `${path} was saved by a collaborator while it opened here; loading their version`);
        void this.workspace.scenes.fileChangedOnDisk(path);
    }

    private async replayUnknown(message: CollabReplayUnknownMessage): Promise<void> {
        const {path} = message;
        const awaited = this.awaiting.get(path);
        if (awaited === undefined) return;
        awaited.attempts++;
        if (awaited.attempts < REPLAY_ATTEMPTS) {
            setTimeout(() => {
                if (this.awaiting.get(path) === awaited && !this.ended) this.channel.send({type: "opened", path, version: awaited.version});
            }, REPLAY_RETRY_DELAY_MS);
            return;
        }
        this.awaiting.delete(path);
        this.workspace.notice("warn", `${path} on disk is not the version the session's unsaved edits started from; applying those edits to it anyway`);
        await this.records.ensure();
        if (this.records.isLoaded(path)) await this.applyInOrder(message.ops);
    }

    private async savedElsewhere(message: CollabStampedSavedMessage): Promise<void> {
        const {path} = message;
        if (this.awaiting.has(path)) return;
        const ownEditsAfter = this.pending.some(pending => pending.path === path && !pending.detached);
        const sameContent = !ownEditsAfter && (this.lastAppliedSeqs.get(path) ?? NO_SEQ) <= message.throughSeq;
        await this.workspace.scenes.savedElsewhere(path, message.version, sameContent);
    }

    private memberName(memberId: CollabMemberId): string {
        if (memberId === this.selfIdOrNone) return "you";
        return this.members.find(member => member.id === memberId)?.name ?? "a collaborator who left";
    }

    private reportDropped(): void {
        if (this.droppedBy.size === 0) return;
        const total = [...this.droppedBy.values()].reduce((sum, count) => sum + count, 0);
        const authors = [...this.droppedBy.keys()].map(memberId => this.memberName(memberId)).join(", ");
        this.droppedBy.clear();
        this.workspace.notice("warn", `Dropped ${total === 1 ? "1 edit" : `${total} edits`} (by ${authors}) to entities that no longer exist`);
    }

    private presenceNow(): CollabPresence {
        const scenes = this.workspace.scenes;
        const pathOf = (sceneId: number): string | null => scenes.worldScenes.scenes.find(scene => scene.id === sceneId)?.path ?? null;
        const selection: CollabRecordRef[] = [];
        for (const entity of this.workspace.selection.slice(0, MAX_PRESENCE_SELECTION)) {
            const summary = this.workspace.summaryOf(entity);
            const path = summary === undefined ? null : pathOf(summary.sceneId);
            if (summary !== undefined && path !== null && summary.recordId !== null) selection.push({path, recordId: summary.recordId});
        }
        return {activeScene: scenes.activeTab.main?.path ?? null, selection};
    }

    private sendPresence(): void {
        if (this.ended || !this.connected) return;
        const presence = this.presenceNow();
        const text = JSON.stringify(presence);
        if (text === this.sentPresence) return;
        this.sentPresence = text;
        this.channel.send({type: "presence", presence});
    }
}

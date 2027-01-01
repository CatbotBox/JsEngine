import type {Entity} from "../../engine/core";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {NetworkClientTransport, NetworkLinkSettings} from "../../engine/network";
import {connectToRoom, NetworkRoomArrival, NetworkRoomClient} from "../../engine/network/room";
import type {NetworkMessageLink, NetworkRoomChatMessage} from "../../engine/network/room";
import {parseSceneDocument} from "../../engine/scene/sceneDocument";
import {
    COLLAB_LINK_SETTINGS,
    COLLAB_PROTOCOL_VERSION,
    isCollabEditorsEvent,
    isCollabFieldOperation,
    isCollabGreeting,
    isCollabNews,
    isCollabPresence,
    isCollabRole,
    MAX_PRESENCE_SELECTION,
    MAX_RECORD_ID_ALLOCATION,
    REPLAY_FROM_THE_START,
    SESSION_EDITORS_EVENT,
} from "../project/collabProtocol";
import type {
    CollabAllocatedNews,
    CollabGreeting,
    CollabMember,
    CollabMemberId,
    CollabNews,
    CollabOperation,
    CollabPresence,
    CollabRecordId,
    CollabRecordRef,
    CollabReplayNews,
    CollabReplayStaleNews,
    CollabRequest,
    CollabRole,
    CollabSavedNews,
    CollabStampedOperation,
    CollabStampedOperationNews,
} from "../project/collabProtocol";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import {SHARING_ENDED} from "../project/sharingApi";
import {applyOperation, InverseCapture, NO_INVERSE, onPath} from "./collabOperations";
import type {CollabPathedOperation, CollabWorld} from "./collabOperations";
import {CollabRecords} from "./collabRecords";
import {CollabRequester} from "./collabRequester";
import {areApart} from "./collabPaints";
import type {OwnOperationSink} from "./collabRequester";
import {newWritesOf, splitByWritten, withoutFieldEditsOf} from "./collabRestoring";
import {sceneDiffOperations} from "./collabSceneDiff";
import type {DiffedOperation} from "./collabSceneDiff";
import {recordKey, RESOURCES_RECORD, withoutWrittenFields, writeKey, writesOf, writtenKeysOf} from "./collabWrites";
import type {CollabWrite} from "./collabWrites";
import type {EditorWorkspace} from "./editorWorkspace";
import {readVersionedText} from "./loadedFileVersions";
import type {EditorRequester, EntityRef, EntityStableKey, UndoCommand, UndoDirection, UndoGuard, UndoWrite} from "./undoStack";
import type {CollabPosition, WorkspaceCollaboration} from "./workspaceCollaboration";
import {isFieldOfComponent, isPresenceField} from "./writtenFields";

export interface CollabPresenceSource {
    onLatest(eventName: string, listener: (data: unknown) => void): () => void;
}

export interface CollabSessionOptions {
    readonly transport: NetworkClientTransport;
    readonly url: () => string;
    readonly linkSettings?: NetworkLinkSettings;
    readonly name: string | null;
    readonly presence?: CollabPresenceSource;
}

interface PendingOperation {
    readonly opId: number;
    readonly path: string;
    readonly op: CollabOperation;
    readonly appliedOnEcho: boolean;
    inverse: readonly CollabPathedOperation[];
    detached: boolean;
    unsent: boolean;
    stamped: boolean;
}

interface AwaitedReplay {
    readonly version: ProjectFileVersion;
    attempts: number;
    known: boolean;
    throughSeq: number;
    ops: CollabStampedOperation[];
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

interface Writer {
    readonly member: CollabMemberId;
    readonly order: number;
}

const Phase = {
    Waiting: "waiting",
    Joining: "joining",
    Joined: "joined",
    Rejoining: "rejoining",
    Ended: "ended",
} as const;

type Phase = typeof Phase[keyof typeof Phase];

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
export const CATCH_UP_TIMEOUT_MS = 10_000;
export const ALLOCATION_TIMEOUT_MS = 10_000;
export const REPLAY_RETRY_DELAY_MS = 250;
export const REPLAY_ATTEMPTS = 8;
export const RECORD_ID_BLOCK = 32;
export const SAVE_NOTICE_WAIT_MS = 1000;
export const FIRST_REJOIN_DELAY_MS = 250;
export const MAX_REJOIN_DELAY_MS = 15_000;
export const EDITORS_TO_COLLABORATE = 2;
export const LEFT_SESSION = "Left the collaboration session";
export const LOST_SESSION = "Lost the collaboration session";
export const REJOINED_SESSION = "Rejoined the collaboration session";
export const REOPEN_TO_JOIN = "Your edits stay in this editor; reopen the project to join again.";
export const REOPEN_WITH_NEW_CODE = "With a new code you can reopen the project to join again.";
export const SAVE_WITH_NEW_CODE = "Your edits stay in this editor. With a new code you can save them, then reopen the project to join again.";
export const ALLOCATION_FAILED = "The collaboration session did not reserve record ids for the new entities; try again";
export const ALLOCATION_WHILE_REJOINING = "New entities need record ids from the collaboration session, which is reconnecting; try again in a moment";
export const DELETED_SINCE = "an entity it changes no longer exists";
export const EXISTS_AGAIN = "the entities it brings back exist again";

const NO_WRITES: readonly UndoWrite[] = [];
const NO_OPERATIONS: readonly PendingOperation[] = [];
const NOTHING_DIFFERS: readonly DiffedOperation[] = [];
const FIRST_ID = 1;
const NO_SEQ = 0;
const NO_ORDER = -1;
const ALONE = 1;
const OWN_WRITER = -1;
const FORMER_MEMBER = -2;
const NOT_FOUND = -1;
const REJOIN_BACKOFF_FACTOR = 2;
const APPLIED_HERE_FIRST = false;
const APPLIED_ON_ECHO = true;

function editsText(count: number): string {
    return count === 1 ? "1 edit" : `${count} edits`;
}

function changedOnDiskText(path: string): string {
    return `${path} changed on disk while you edited it alone, so your unsaved changes to it stay in this editor; saving asks whether to overwrite it`;
}

function keysWrittenWhole(live: readonly PendingOperation[]): Set<string> {
    return writtenKeysOf(live.filter(({op}) => op.kind !== "paintTiles"));
}

export class CollabSession implements WorkspaceCollaboration, OwnOperationSink, UndoGuard {
    public readonly requester: CollabRequester;
    private readonly room: NetworkRoomClient<CollabPresence, CollabRole, CollabNews, CollabGreeting, CollabRequest>;
    private readonly records: CollabRecords;
    private readonly world: CollabWorld;
    private readonly pending: PendingOperation[] = [];
    private readonly inbox: CollabNews[] = [];
    private readonly awaiting = new Map<string, AwaitedReplay>();
    private readonly backlog = new Map<string, CollabStampedOperation[]>();
    private readonly lastAppliedSeqs = new Map<string, number>();
    private readonly ownAppliedBefore = new Map<string, number>();
    private readonly savedVersions = new Map<string, ProjectFileVersion>();
    private readonly idBlocks = new Map<string, IdBlock>();
    private readonly allocations = new Map<number, (reply: CollabAllocatedNews | undefined) => void>();
    private readonly arrivalWaiters = new Set<() => void>();
    private readonly droppedBy = new Map<CollabMemberId, number>();
    private readonly writers = new Map<string, Map<string, Writer>>();
    private readonly untrackedPaths = new Set<string>();
    private readonly restoring = new Map<string, readonly PendingOperation[]>();
    private readonly stopListening: (() => void)[];
    private readonly connection: Promise<boolean>;
    private resolveConnection: (connected: boolean) => void = () => undefined;
    private readonly editorsCounted: Promise<void>;
    private resolveEditorsCounted: () => void = () => undefined;
    private link: NetworkMessageLink | undefined;
    private phase: Phase = Phase.Waiting;
    private resyncing = false;
    private rejoinDelayMs = FIRST_REJOIN_DELAY_MS;
    private rejoinTimer: ReturnType<typeof setTimeout> | undefined;
    private drainScheduled = false;
    private settledCleanly = false;
    private nextOpId = FIRST_ID;
    private nextRequestId = FIRST_ID;
    private lastSeq = NO_SEQ;
    private writeOrder = 0;
    private roomsLeft = 0;

    public constructor(private readonly workspace: EditorWorkspace, private readonly options: CollabSessionOptions) {
        const raw: EditorRequester = {request: request => workspace.session.client.request(request)};
        this.records = new CollabRecords(raw, () => this.pinRefs());
        this.world = {
            raw,
            records: this.records,
            entityShapes: typeName => workspace.entityValueShapes(typeName),
            resourceShapes: typeName => workspace.resourceValueShapes(typeName),
            readProjectText: path => workspace.session.files.readText(path),
        };
        this.requester = new CollabRequester(this.world, this);
        this.room = new NetworkRoomClient<CollabPresence, CollabRole, CollabNews, CollabGreeting, CollabRequest>({
            version: COLLAB_PROTOCOL_VERSION,
            name: workspace.displayName ?? options.name,
            isPresence: isCollabPresence,
            isRole: isCollabRole,
            isBody: isCollabNews,
            isGreeting: isCollabGreeting,
        }, {
            joined: (greeting, arrival) => this.welcomed(greeting, arrival),
            membersChanged: () => workspace.emit("collaborators"),
            chatChanged: () => workspace.emit("chat"),
            received: news => this.received(news),
            refused: reason => this.left(reason),
        });
        this.connection = new Promise(resolve => this.resolveConnection = resolve);
        this.editorsCounted = new Promise(resolve => this.resolveEditorsCounted = resolve);
        const presenceChanged = (): void => this.sendPresence();
        this.stopListening = [workspace.on("selection", presenceChanged), workspace.on("document", presenceChanged), workspace.on("entities", presenceChanged)];
        const presence = options.presence;
        if (presence === undefined) this.connect();
        else this.stopListening.push(presence.onLatest(SESSION_EDITORS_EVENT, data => this.editorsChanged(data)));
    }

    public get members(): readonly CollabMember[] {
        return this.room.members;
    }

    public get chat(): readonly NetworkRoomChatMessage[] {
        return this.room.chat;
    }

    public get unreadChat(): number {
        return this.room.unreadChat;
    }

    public get selfIdOrNone(): CollabMemberId | undefined {
        return this.room.selfIdOrNone;
    }

    public get relaying(): boolean {
        return (this.phase === Phase.Joined || this.phase === Phase.Rejoining) && this.workspace.mode === "edit";
    }

    public get sharesWithOthers(): boolean {
        return this.relaying && this.members.length > ALONE;
    }

    public get joined(): boolean {
        return this.phase === Phase.Joined;
    }

    public get rejoining(): boolean {
        return this.phase === Phase.Rejoining;
    }

    public get idle(): boolean {
        const settling = this.phase === Phase.Joining || this.phase === Phase.Rejoining || this.resyncing;
        return !settling && this.pending.length === 0 && this.inbox.length === 0 && this.awaiting.size === 0 && !this.drainScheduled;
    }

    public get settled(): boolean {
        return this.rejoining || this.idle;
    }

    public get position(): CollabPosition {
        return {room: this.roomsLeft, appliedSeqs: new Map(this.lastAppliedSeqs), nextOpId: this.nextOpId};
    }

    public get undoGuard(): UndoGuard | undefined {
        return this.relaying ? this : undefined;
    }

    private get connected(): boolean {
        return this.phase === Phase.Joined;
    }

    public whenConnected(): Promise<boolean> {
        return this.connection;
    }

    public selectorsOf(path: string, recordId: CollabRecordId): readonly CollabMember[] {
        return this.members.filter(member => member.id !== this.selfIdOrNone && member.presence.selection.some(ref => ref.path === path && ref.recordId === recordId));
    }

    public detach(): void {
        if (this.phase === Phase.Ended) return;
        const link = this.link;
        this.end();
        link?.close();
    }

    public rename(nameOrDefault: string | null): void {
        this.room.rename(nameOrDefault ?? this.options.name);
    }

    public sendChat(text: string): boolean {
        return this.room.say(text);
    }

    public markChatRead(): void {
        this.room.markChatRead();
    }

    public sessionReplaced(): void {
        this.pinRefs();
        this.records.invalidate();
    }

    public editingResumed(): void {
        if (this.untrackedPaths.size > 0) void this.workspace.run(() => this.shareLoadedUntrackedEdits());
        this.scheduleDrain();
    }

    public sceneLoaded(path: string, version: ProjectFileVersion): void {
        if (this.phase === Phase.Ended) return;
        for (const pending of [...this.pending]) {
            if (pending.path !== path) continue;
            if (pending.unsent || pending.stamped) {
                this.forget(pending);
                continue;
            }
            pending.detached = true;
            pending.inverse = NO_INVERSE;
        }
        this.untrackedPaths.delete(path);
        this.restoring.delete(path);
        this.backlog.delete(path);
        this.lastAppliedSeqs.delete(path);
        this.ownAppliedBefore.delete(path);
        this.records.invalidate();
        if (!this.connected) return;
        this.awaitReplay(path, version);
    }

    public canReturnTo(position: CollabPosition): boolean {
        return position.room === this.roomsLeft;
    }

    public async returnedTo({appliedSeqs, nextOpId}: CollabPosition, paths: readonly string[]): Promise<void> {
        this.records.invalidate();
        if (this.phase === Phase.Ended) return;
        for (const path of paths) {
            this.backlog.delete(path);
            this.lastAppliedSeqs.set(path, appliedSeqs.get(path) ?? NO_SEQ);
            this.ownAppliedBefore.set(path, nextOpId);
        }
        await this.redo(this.liveOwnOperations().filter(pending => pending.opId >= nextOpId && paths.includes(pending.path)), []);
        for (const path of paths) {
            const version = this.workspace.fileVersions.of(path);
            if (this.connected && version !== undefined) this.awaitReplay(path, version);
        }
    }

    public async settle(): Promise<boolean> {
        this.settledCleanly = false;
        if (!this.connected) return false;
        const deadline = Date.now() + SETTLE_TIMEOUT_MS;
        for (;;) {
            await this.processInbox(PreviewPolicy.ApplyDuringPreview);
            if (this.pending.length === 0 && this.awaiting.size === 0) return this.settledCleanly = true;
            const remainingMs = deadline - Date.now();
            if (!this.connected || remainingMs <= 0) return false;
            await this.nextArrival(remainingMs);
        }
    }

    public async whenCaughtUp(): Promise<void> {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<void>(resolve => timer = setTimeout(resolve, CATCH_UP_TIMEOUT_MS));
        await Promise.race([this.catchUp(), timeout]).finally(() => clearTimeout(timer));
    }

    private async catchUp(): Promise<void> {
        await this.editorsCounted;
        if (this.phase === Phase.Waiting || !(await this.connection)) return;
        await this.workspace.run(() => this.settle());
    }

    public sceneSaved(path: string): void {
        const settled = this.settledCleanly;
        this.settledCleanly = false;
        const version = this.workspace.fileVersions.of(path);
        if (!settled || !this.connected || version === undefined) return;
        this.room.send({type: "saved", path, version, throughSeq: this.lastSeq});
    }

    public async awaitSaveNotice(path: string, version: ProjectFileVersion): Promise<void> {
        if (!this.connected || this.members.length <= ALONE) return;
        const deadline = Date.now() + SAVE_NOTICE_WAIT_MS;
        for (;;) {
            await this.processInbox(PreviewPolicy.ApplyDuringPreview);
            const remainingMs = deadline - Date.now();
            if (this.savedVersions.get(path) === version || this.workspace.scenes.isSavedWithEdits(path) || !this.connected || remainingMs <= 0) return;
            await this.nextArrival(remainingMs);
        }
    }

    public async documentsRestored(): Promise<void> {
        if (this.phase === Phase.Ended || (this.backlog.size === 0 && this.untrackedPaths.size === 0)) return;
        await this.shareLoadedUntrackedEdits();
        await this.records.refresh();
        for (const [path, ops] of [...this.backlog]) {
            if (this.records.isLoaded(path)) {
                this.backlog.delete(path);
                if (this.awaiting.has(path)) await this.applyInOrder(ops);
                else await this.takeOver(path, ops);
            } else if (this.workspace.scenes.tabs.tabHolding(path) === undefined) {
                this.backlog.delete(path);
            }
        }
        this.reportDropped();
    }

    public async shareUnsavedScenes(paths: readonly string[]): Promise<void> {
        for (const path of paths) this.untrackedPaths.add(path);
        await this.shareLoadedUntrackedEdits();
    }

    public async allocateRecordIds(path: string, count: number): Promise<CollabRecordId[]> {
        const ids: CollabRecordId[] = [];
        const held = this.idBlocks.get(path);
        while (held !== undefined && ids.length < count && held.next < held.end) ids.push(held.next++);
        while (ids.length < count) {
            if (!this.connected) throw new Error(this.phase === Phase.Rejoining ? ALLOCATION_WHILE_REJOINING : ALLOCATION_FAILED);
            await this.records.ensure();
            const wanted = Math.min(Math.max(count - ids.length, RECORD_ID_BLOCK), MAX_RECORD_ID_ALLOCATION);
            const reply = await this.requestAllocation(path, wanted, Math.max(this.records.highestGivenRecordId(path), ...ids));
            if (reply === undefined) throw new Error(ALLOCATION_FAILED);
            const block: IdBlock = {next: reply.first, end: reply.first + reply.count};
            this.idBlocks.set(path, block);
            while (ids.length < count && block.next < block.end) ids.push(block.next++);
        }
        return ids;
    }

    public sent(path: string, op: CollabOperation, inverse: readonly CollabPathedOperation[]): void {
        if (this.phase === Phase.Ended || this.phase === Phase.Waiting || this.workspace.readOnly) return;
        this.queue(path, op, inverse, APPLIED_HERE_FIRST);
    }

    public async sentInServerOrder(path: string, op: CollabOperation): Promise<void> {
        if (!this.connected) {
            await applyOperation(this.world, path, op, InverseCapture.Skipped);
            this.sent(path, op, NO_INVERSE);
            return;
        }
        const queued = this.queue(path, op, NO_INVERSE, APPLIED_ON_ECHO);
        const deadline = Date.now() + SETTLE_TIMEOUT_MS;
        for (;;) {
            await this.processInbox(PreviewPolicy.ApplyDuringPreview);
            const remainingMs = deadline - Date.now();
            if (!this.pending.includes(queued) || !this.connected || remainingMs <= 0) return;
            await this.nextArrival(remainingMs);
        }
    }

    public async allows(command: UndoCommand, direction: UndoDirection): Promise<boolean> {
        const writes = command.writes?.(direction) ?? NO_WRITES;
        if (writes.length === 0 || !this.relaying) return true;
        await this.records.refresh();
        const reason = this.blockedReason(writes);
        if (reason === undefined) return true;
        this.workspace.notice("warn", `Skipped ${direction === "undo" ? "undoing" : "redoing"} "${command.label}": ${reason}`);
        return false;
    }

    private queue(path: string, op: CollabOperation, inverse: readonly CollabPathedOperation[], appliedOnEcho: boolean): PendingOperation {
        const unsent = !this.connected || this.restoring.has(path) || this.pending.some(pending => pending.unsent && pending.path === path);
        const pending: PendingOperation = {opId: this.nextOpId++, path, op, appliedOnEcho, inverse, detached: false, unsent, stamped: false};
        this.pending.push(pending);
        if (!appliedOnEcho && op.kind !== "paintTiles") this.noteWrites(writesOf(path, op), OWN_WRITER);
        if (!unsent) this.room.send({type: "op", opId: pending.opId, path, op});
        return pending;
    }

    private forget(pending: PendingOperation): void {
        const index = this.pending.indexOf(pending);
        if (index >= 0) this.pending.splice(index, 1);
    }

    private connect(): void {
        if (this.phase === Phase.Ended) return;
        this.rejoinTimer = undefined;
        if (this.phase === Phase.Waiting) this.phase = Phase.Joining;
        this.resolveEditorsCounted();
        this.link = connectToRoom(this.room, this.options.transport, this.options.url(), (reason, detail) => this.disconnected(reason, detail), {settings: this.options.linkSettings ?? COLLAB_LINK_SETTINGS});
    }

    private awaitReplay(path: string, version: ProjectFileVersion): void {
        this.awaiting.set(path, {version, attempts: 0, known: true, throughSeq: REPLAY_FROM_THE_START, ops: []});
        this.askForReplay(path, version, REPLAY_FROM_THE_START);
    }

    private askForReplay(path: string, version: ProjectFileVersion, afterSeq: number): void {
        this.room.send({type: "opened", path, version, afterSeq});
    }

    private editorsChanged(data: unknown): void {
        if (this.phase === Phase.Rejoining) this.rejoinNow();
        if (this.phase !== Phase.Waiting || !isCollabEditorsEvent(data)) return;
        if (data.shared || data.count >= EDITORS_TO_COLLABORATE) this.connect();
        this.resolveEditorsCounted();
    }

    private rejoinNow(): void {
        if (this.rejoinTimer === undefined) return;
        clearTimeout(this.rejoinTimer);
        this.connect();
    }

    private requestAllocation(path: string, count: number, floor: number): Promise<CollabAllocatedNews | undefined> {
        if (!this.connected) return Promise.resolve(undefined);
        const requestId = this.nextRequestId++;
        return new Promise(resolve => {
            const timer = setTimeout(() => finish(undefined), ALLOCATION_TIMEOUT_MS);
            const finish = (reply: CollabAllocatedNews | undefined): void => {
                clearTimeout(timer);
                this.allocations.delete(requestId);
                resolve(reply);
            };
            this.allocations.set(requestId, finish);
            this.room.send({type: "allocate", requestId, path, count, floor});
        });
    }

    private received(news: CollabNews): void {
        if (this.phase === Phase.Ended) return;
        if (news.type === "allocated") {
            this.allocations.get(news.requestId)?.(news);
            return;
        }
        this.inbox.push(news);
        this.wakeArrivals();
        this.scheduleDrain();
    }

    private welcomed({seq}: CollabGreeting, arrival: NetworkRoomArrival): void {
        const rejoined = this.phase === Phase.Rejoining;
        if (arrival === NetworkRoomArrival.ToNewRoom) this.forgetFormerRoom();
        if (arrival === NetworkRoomArrival.ToNewRoom && rejoined) this.restoreOnReplay();
        this.lastSeq = Math.max(this.lastSeq, seq);
        this.phase = Phase.Joined;
        this.rejoinDelayMs = FIRST_REJOIN_DELAY_MS;
        this.resolveConnection(true);
        this.sendPresence();
        if (rejoined) this.workspace.notice("info", REJOINED_SESSION);
        this.resyncing = true;
        void this.workspace.run(async () => {
            try {
                await this.resync(arrival);
            } finally {
                this.resyncing = false;
            }
        });
    }

    private forgetFormerRoom(): void {
        this.roomsLeft++;
        this.lastSeq = NO_SEQ;
        this.lastAppliedSeqs.clear();
        this.idBlocks.clear();
        for (const [path, ops] of this.backlog) this.backlog.set(path, ops.map(op => ({...op, seq: NO_SEQ, memberId: FORMER_MEMBER})));
        for (const fields of this.writers.values()) {
            for (const [field, {member, order}] of fields) if (member !== OWN_WRITER) fields.set(field, {member: FORMER_MEMBER, order});
        }
    }

    private heldScenes(): Map<string, ProjectFileVersion> {
        const held = new Map<string, ProjectFileVersion>();
        for (const tab of this.workspace.scenes.tabs.tabs) {
            for (const entry of tab.scenes) {
                const version = entry.path === null || !entry.loaded ? undefined : this.workspace.fileVersions.of(entry.path);
                if (entry.path !== null && version !== undefined) held.set(entry.path, version);
            }
        }
        return held;
    }

    private async resync(arrival: NetworkRoomArrival): Promise<void> {
        if (!this.connected) return;
        const sharesAnew = arrival === NetworkRoomArrival.ToNewRoom && !this.workspace.readOnly;
        const held = this.heldScenes();
        for (const pending of [...this.pending]) {
            const sharedWithTheScene = sharesAnew && !pending.appliedOnEcho && !this.restoring.has(pending.path);
            if (pending.unsent && (!held.has(pending.path) || sharedWithTheScene)) this.forget(pending);
        }
        if (sharesAnew) await this.shareUntrackedEdits();
        for (const [path, version] of held) {
            if (!this.connected) return;
            this.awaitReplay(path, version);
        }
    }

    private dirtyPaths(): string[] {
        return this.workspace.scenes.tabs.tabs.flatMap(tab => tab.scenes.flatMap(entry => entry.loaded && entry.dirty && entry.path !== null ? [entry.path] : []));
    }

    private restoreOnReplay(): void {
        for (const path of new Set([...this.dirtyPaths(), ...this.backlog.keys()])) {
            this.untrackedPaths.delete(path);
            const since = this.liveOwnOperations().filter(pending => pending.path === path);
            for (const pending of since) this.forget(pending);
            this.restoring.set(path, [...this.restoring.get(path) ?? NO_OPERATIONS, ...since]);
        }
    }

    private async takeOver(path: string, ops: readonly CollabStampedOperation[]): Promise<void> {
        const since = this.restoring.get(path);
        if (since === undefined) {
            await this.applyInOrder(ops);
            return;
        }
        await this.applyInOrder(ops.filter(op => op.memberId === FORMER_MEMBER));
        await this.restore(path, since, ops.filter(op => op.memberId !== FORMER_MEMBER));
        this.resendUnsent(path);
    }

    private async restore(path: string, since: readonly PendingOperation[], ops: readonly CollabStampedOperation[]): Promise<void> {
        const version = this.workspace.fileVersions.of(path);
        const onDisk = await readVersionedText(this.workspace.session.files, path).catch(() => undefined);
        await this.records.refresh();
        const sceneId = this.records.sceneIdOf(path);
        this.restoring.delete(path);
        this.pending.unshift(...since);
        if (version === undefined || onDisk === undefined || onDisk.version !== version || sceneId === undefined) {
            this.workspace.notice("warn", changedOnDiskText(path));
            await this.applyInOrder(ops);
            return;
        }
        const live = this.liveOwnOperations();
        const recreated = await this.rollBack(live);
        const current = await this.world.raw.request({op: "saveScene", scene: {id: sceneId, path}});
        const former = sceneDiffOperations(parseSceneDocument(onDisk.text), parseSceneDocument(current.sceneText));
        const {known, unknown} = this.workspace.readOnly ? {known: former, unknown: NOTHING_DIFFERS} : splitByWritten(path, former, writtenKeysOf(ops), ops.map(({op}) => op));
        recreated.push(...await this.rollBack(known.map(({op, inverse}) => ({path, op, inverse: onPath(path, inverse)}))));
        const ownKeys = keysWrittenWhole(live);
        for (const op of ops) await this.applyOne(op, op.op, ownKeys, newWritesOf(path, op.op, former));
        await this.redo(live, recreated);
        this.pending.unshift(...withoutFieldEditsOf(path, unknown, ownKeys).map(({op, inverse}): PendingOperation => ({
            opId: this.nextOpId++, path, op, appliedOnEcho: APPLIED_HERE_FIRST, inverse: onPath(path, inverse), detached: false, unsent: true, stamped: false,
        })));
    }

    private async shareUntrackedEdits(): Promise<void> {
        for (const path of this.dirtyPaths()) if (!this.restoring.has(path)) this.untrackedPaths.add(path);
        await this.shareLoadedUntrackedEdits();
    }

    private async shareLoadedUntrackedEdits(): Promise<void> {
        if (this.untrackedPaths.size === 0 || !this.connected || this.workspace.mode !== "edit") return;
        await this.records.refresh();
        for (const path of [...this.untrackedPaths]) {
            if (!this.connected || !this.records.isLoaded(path)) continue;
            this.untrackedPaths.delete(path);
            await this.shareEditsOf(path);
        }
    }

    private async shareEditsOf(path: string): Promise<void> {
        const version = this.workspace.fileVersions.of(path);
        const onDisk = await readVersionedText(this.workspace.session.files, path).catch(() => undefined);
        await this.records.refresh();
        const sceneId = this.records.sceneIdOf(path);
        if (version === undefined || onDisk === undefined || onDisk.version !== version || sceneId === undefined) {
            this.workspace.notice("warn", changedOnDiskText(path));
            return;
        }
        const current = await this.world.raw.request({op: "saveScene", scene: {id: sceneId, path}});
        for (const {op, inverse} of sceneDiffOperations(parseSceneDocument(onDisk.text), parseSceneDocument(current.sceneText))) this.sent(path, op, onPath(path, inverse));
    }

    private disconnected(reason: NetworkCloseReason, detail: string): void {
        this.link = undefined;
        if (this.phase === Phase.Ended) return;
        if (this.phase === Phase.Joining) this.end();
        else if (reason === NetworkCloseReason.MessageTooLarge) this.left(detail);
        else this.dropped(detail);
    }

    private left(reason: string): void {
        if (this.phase === Phase.Ended) return;
        this.end();
        this.workspace.notice("warn", `${LEFT_SESSION}: ${reason}. ${this.adviceAfter(reason)}`);
    }

    private adviceAfter(reason: string): string {
        if (reason !== SHARING_ENDED) return REOPEN_TO_JOIN;
        return this.workspace.readOnly ? REOPEN_WITH_NEW_CODE : SAVE_WITH_NEW_CODE;
    }

    private dropped(detail: string): void {
        const firstDrop = this.phase === Phase.Joined;
        this.phase = Phase.Rejoining;
        for (const pending of [...this.pending]) {
            if (pending.detached) this.forget(pending);
            else pending.unsent = true;
        }
        this.awaiting.clear();
        for (const finish of [...this.allocations.values()]) finish(undefined);
        if (firstDrop) this.workspace.notice("warn", `${LOST_SESSION}: ${detail}; rejoining`);
        this.rejoinTimer = setTimeout(() => this.connect(), this.rejoinDelayMs);
        this.rejoinDelayMs = Math.min(this.rejoinDelayMs * REJOIN_BACKOFF_FACTOR, MAX_REJOIN_DELAY_MS);
        this.wakeArrivals();
    }

    private end(): void {
        this.phase = Phase.Ended;
        this.link = undefined;
        if (this.rejoinTimer !== undefined) clearTimeout(this.rejoinTimer);
        this.rejoinTimer = undefined;
        this.resolveConnection(false);
        this.resolveEditorsCounted();
        for (const stop of this.stopListening) stop();
        for (const finish of [...this.allocations.values()]) finish(undefined);
        this.inbox.length = 0;
        this.pending.length = 0;
        this.awaiting.clear();
        this.wakeArrivals();
        this.room.forgetChat();
        this.room.disconnected();
    }

    private canApply(policy: PreviewPolicy): boolean {
        if (this.phase === Phase.Ended || this.workspace.closed || this.workspace.mode !== "edit") return false;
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

    private isRemoteOperation(message: CollabNews): message is CollabStampedOperationNews {
        return message.type === "op" && !this.room.isOwn(message.memberId);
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

    private async process(message: CollabNews): Promise<void> {
        switch (message.type) {
            case "op":
                await this.acknowledge(message);
                return;
            case "saved":
                this.lastSeq = Math.max(this.lastSeq, message.seq);
                this.savedVersions.set(message.path, message.version);
                if (!this.room.isOwn(message.memberId)) await this.savedElsewhere(message);
                return;
            case "replay":
                await this.gather(message);
                return;
            case "replayStale":
                this.replayStale(message);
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
        if (this.awaiting.has(own.path)) {
            this.pending[index].stamped = true;
            return;
        }
        const [acknowledged] = this.pending.splice(index, 1);
        if (acknowledged.appliedOnEcho) await this.applyRemote([own]);
        else if (!acknowledged.detached) this.lastAppliedSeqs.set(own.path, Math.max(this.lastAppliedSeqs.get(own.path) ?? NO_SEQ, own.seq));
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

    private liveOwnOperations(): PendingOperation[] {
        return this.pending.filter(pending => !pending.detached && !pending.appliedOnEcho);
    }

    private async applyInOrder(ops: readonly CollabStampedOperation[]): Promise<void> {
        if (ops.length === 0) return;
        const live = this.liveOwnOperations();
        const ownKeys = keysWrittenWhole(live);
        if (live.length === 0) {
            for (const op of ops) await this.applyOne(op, op.op, ownKeys);
            return;
        }
        if ([...ops, ...live].every(({op}) => isCollabFieldOperation(op) || op.kind === "paintTiles") && areApart(ops, live)) {
            for (const op of ops) await this.applyOne(op, withoutWrittenFields(op.path, op.op, ownKeys), ownKeys);
            return;
        }
        const recreated = await this.rollBack(live);
        for (const op of ops) await this.applyOne(op, op.op, ownKeys);
        await this.redo(live, recreated);
    }

    private async applyOne(stamped: CollabStampedOperation, opOrNone: CollabOperation | undefined, ownKeys: ReadonlySet<string>, written: readonly CollabWrite[] = writesOf(stamped.path, stamped.op)): Promise<void> {
        if (opOrNone !== undefined) {
            const outcome = await applyOperation(this.world, stamped.path, opOrNone, InverseCapture.Skipped);
            if (outcome.droppedEdits > 0) this.droppedBy.set(stamped.memberId, (this.droppedBy.get(stamped.memberId) ?? 0) + outcome.droppedEdits);
        }
        const own = this.room.isOwn(stamped.memberId);
        const writes = written.filter(write => own || !ownKeys.has(writeKey(write)));
        if (!own || stamped.op.kind !== "paintTiles") this.noteWrites(writes, own ? OWN_WRITER : stamped.memberId);
        this.lastAppliedSeqs.set(stamped.path, Math.max(this.lastAppliedSeqs.get(stamped.path) ?? NO_SEQ, stamped.seq));
    }

    private async rollBack(live: readonly Pick<PendingOperation, "path" | "op" | "inverse">[]): Promise<RecreatedRecord[]> {
        const recreated: RecreatedRecord[] = [];
        for (const pending of [...live].reverse()) {
            if (pending.op.kind === "instantiate") {
                await this.records.ensure();
                for (const recordId of pending.op.recordIds) {
                    const handle = this.records.entityOf(pending.path, recordId);
                    if (handle !== undefined) recreated.push({path: pending.path, recordId, handle});
                }
            }
            for (const inverse of pending.inverse) await applyOperation(this.world, inverse.path, inverse.op, InverseCapture.Skipped);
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

    private async deliver(route: Route, path: string, ops: readonly CollabStampedOperation[]): Promise<void> {
        if (ops.length === 0) return;
        if (route === Route.World) await this.applyInOrder(ops);
        else if (route === Route.Backlog) this.backlogOf(path).push(...ops);
    }

    private async gather({path, version, known, afterSeq, ops, complete}: CollabReplayNews): Promise<void> {
        const awaited = this.awaiting.get(path);
        if (awaited === undefined || awaited.version !== version) return;
        if (!known && ++awaited.attempts < REPLAY_ATTEMPTS) {
            setTimeout(() => {
                if (this.awaiting.get(path) === awaited && this.connected) this.askForReplay(path, version, REPLAY_FROM_THE_START);
            }, REPLAY_RETRY_DELAY_MS);
            return;
        }
        if (afterSeq !== REPLAY_FROM_THE_START && (afterSeq !== awaited.throughSeq || known !== awaited.known)) {
            if (known !== awaited.known) this.askForReplay(path, version, REPLAY_FROM_THE_START);
            return;
        }
        if (afterSeq === REPLAY_FROM_THE_START) awaited.ops = [];
        awaited.known = known;
        awaited.ops.push(...ops);
        if (!complete) {
            awaited.throughSeq = ops[ops.length - 1].seq;
            this.askForReplay(path, version, awaited.throughSeq);
            return;
        }
        this.awaiting.delete(path);
        if (!known) this.workspace.notice("warn", `${path} on disk is not the version the session's unsaved edits started from; applying those edits to it anyway`);
        await this.replayed(path, awaited.ops);
    }

    private async replayed(path: string, ops: readonly CollabStampedOperation[]): Promise<void> {
        await this.records.ensure();
        const route = this.routeOf(path);
        const seen = Math.max(this.lastAppliedSeqs.get(path) ?? NO_SEQ, ...(this.backlog.get(path) ?? []).map(op => op.seq));
        const ownAppliedBefore = this.ownAppliedBefore.get(path) ?? FIRST_ID;
        let fresh: CollabStampedOperation[] = [];
        for (const op of ops) {
            this.lastSeq = Math.max(this.lastSeq, op.seq);
            const own = this.room.isOwn(op.memberId);
            const index = own ? this.pending.findIndex(pending => pending.opId === op.opId) : NOT_FOUND;
            if (index >= 0) {
                const pending = this.pending[index];
                if (!pending.detached && !pending.appliedOnEcho) {
                    await this.deliver(route, path, fresh);
                    fresh = [];
                    this.forget(pending);
                    this.lastAppliedSeqs.set(path, Math.max(this.lastAppliedSeqs.get(path) ?? NO_SEQ, op.seq));
                    continue;
                }
                this.forget(pending);
                fresh.push(op);
                continue;
            }
            if (op.seq > seen && !(own && op.opId < ownAppliedBefore)) fresh.push(op);
        }
        if (!this.restoring.has(path)) await this.deliver(route, path, fresh);
        else if (route === Route.World) await this.takeOver(path, fresh);
        else if (route === Route.Backlog) this.backlogOf(path).push(...fresh);
        this.resendUnsent(path);
        this.wakeArrivals();
    }

    private resendUnsent(path: string): void {
        for (const pending of this.pending) {
            if (pending.path !== path || !pending.unsent || !this.connected) continue;
            pending.unsent = false;
            this.room.send({type: "op", opId: pending.opId, path, op: pending.op});
        }
    }

    private replayStale({path, version}: CollabReplayStaleNews): void {
        if (this.awaiting.get(path)?.version !== version) return;
        this.awaiting.delete(path);
        const since = this.restoring.get(path);
        this.pending.unshift(...since ?? NO_OPERATIONS);
        this.restoring.delete(path);
        const answered = this.pending.filter(pending => pending.path === path && (pending.unsent || pending.stamped));
        const stayed = answered.filter(pending => !pending.stamped);
        for (const pending of answered) this.forget(pending);
        if (stayed.length > 0) {
            this.workspace.notice("warn", `${editsText(stayed.length)} to ${path} made while disconnected stayed in this editor: a collaborator saved ${path} meanwhile, and saving asks whether to overwrite their version`);
        }
        this.workspace.notice("info", `${path} was saved by a collaborator meanwhile`);
        const roomKnewEveryEdit = since === undefined && !this.untrackedPaths.has(path) && stayed.length === 0;
        const {scenes} = this.workspace;
        void (this.workspace.readOnly || roomKnewEveryEdit ? scenes.savedWithEditsElsewhere(path) : scenes.fileChangedOnDisk(path));
    }

    private async savedElsewhere(message: CollabSavedNews): Promise<void> {
        const {path} = message;
        if (this.awaiting.has(path)) return;
        const ownEditsAfter = this.pending.some(pending => pending.path === path && !pending.detached);
        const sameContent = !ownEditsAfter && (this.lastAppliedSeqs.get(path) ?? NO_SEQ) <= message.throughSeq;
        await this.workspace.scenes.savedElsewhere(path, message.version, sameContent);
    }

    private memberName(memberId: CollabMemberId): string {
        if (this.room.isOwn(memberId)) return "you";
        return this.members.find(member => member.id === memberId)?.name ?? "a collaborator who left";
    }

    private reportDropped(): void {
        if (this.droppedBy.size === 0) return;
        const total = [...this.droppedBy.values()].reduce((sum, count) => sum + count, 0);
        const authors = [...this.droppedBy.keys()].map(memberId => this.memberName(memberId)).join(", ");
        this.droppedBy.clear();
        this.workspace.notice("warn", `Dropped ${editsText(total)} (by ${authors}) to entities that no longer exist`);
    }

    private noteWrites(writes: readonly CollabWrite[], member: CollabMemberId): void {
        for (const write of writes) {
            const order = this.writeOrder++;
            const key = recordKey(write.path, write.record);
            let fields = this.writers.get(key);
            if (fields === undefined) this.writers.set(key, fields = new Map());
            fields.set(write.field, {member, order});
            if (member === OWN_WRITER || !isPresenceField(write.field)) continue;
            for (const field of fields.keys()) if (isFieldOfComponent(field, write.field)) fields.set(field, {member, order});
        }
    }

    private remoteWriterOf(path: string, record: CollabRecordId, field: string): CollabMemberId | undefined {
        const fields = this.writers.get(recordKey(path, record));
        if (fields === undefined) return undefined;
        const direct = fields.get(field);
        if (direct !== undefined && direct.member !== OWN_WRITER) return direct.member;
        if (!isPresenceField(field)) return undefined;
        const since = direct?.order ?? NO_ORDER;
        for (const [other, writer] of fields) if (writer.member !== OWN_WRITER && writer.order > since && isFieldOfComponent(other, field)) return writer.member;
        return undefined;
    }

    private remoteWriterAfterOwn(path: string, record: CollabRecordId): CollabMemberId | undefined {
        const fields = this.writers.get(recordKey(path, record));
        if (fields === undefined) return undefined;
        let lastOwn = NO_ORDER;
        for (const writer of fields.values()) if (writer.member === OWN_WRITER) lastOwn = Math.max(lastOwn, writer.order);
        for (const writer of fields.values()) if (writer.member !== OWN_WRITER && writer.order > lastOwn) return writer.member;
        return undefined;
    }

    private changedByText(memberOrNone: CollabMemberId | undefined): string | undefined {
        return memberOrNone === undefined ? undefined : `${this.memberName(memberOrNone)} changed it since`;
    }

    private pinRefs(): void {
        const refs = this.workspace.refs;
        for (const ref of refs.liveRefs()) {
            const key = this.records.refOf(ref.handle);
            if (key !== undefined) refs.pin(ref, key);
        }
    }

    private resolved(ref: EntityRef): EntityStableKey | undefined {
        const refs = this.workspace.refs;
        if (ref.alive) {
            const live = this.records.refOf(ref.handle);
            if (live !== undefined) {
                refs.pin(ref, live);
                return live;
            }
        }
        const stable = ref.stable;
        const handle = stable === undefined ? undefined : this.records.entityOf(stable.path, stable.recordId);
        if (stable === undefined || handle === undefined) return undefined;
        refs.rebind(ref, handle);
        return stable;
    }

    private blockedReason(writes: readonly UndoWrite[]): string | undefined {
        const destroyedKeys = new Set<string>();
        for (const write of writes) {
            if (write.kind !== "destroy") continue;
            const key = this.resolved(write.ref);
            if (key !== undefined) destroyedKeys.add(recordKey(key.path, key.recordId));
        }
        for (const write of writes) {
            const reason = this.blockOf(write, destroyedKeys);
            if (reason !== undefined) return reason;
        }
        return undefined;
    }

    private blockOf(write: UndoWrite, destroyedKeys: ReadonlySet<string>): string | undefined {
        switch (write.kind) {
            case "resource": {
                const path = this.records.activeScenePath();
                return path === undefined ? undefined : this.changedByText(this.remoteWriterOf(path, RESOURCES_RECORD, write.field));
            }
            case "create": {
                const stable = write.ref.stable;
                const back = stable !== undefined && this.records.entityOf(stable.path, stable.recordId) !== undefined;
                return back && !destroyedKeys.has(recordKey(stable.path, stable.recordId)) ? EXISTS_AGAIN : undefined;
            }
            case "needs":
                return this.resolved(write.ref) === undefined ? DELETED_SINCE : undefined;
            case "field": {
                const key = this.resolved(write.ref);
                return key === undefined ? DELETED_SINCE : this.changedByText(this.remoteWriterOf(key.path, key.recordId, write.field));
            }
            case "destroy": {
                const key = this.resolved(write.ref);
                return key === undefined ? DELETED_SINCE : this.changedByText(this.remoteWriterAfterOwn(key.path, key.recordId));
            }
        }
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
        return {activeScene: scenes.activeTab.main?.path ?? null, selection, unsavedFiles: this.workspace.unsavedFiles};
    }

    private sendPresence(): void {
        if (!this.connected) return;
        this.room.setPresence(this.presenceNow());
    }
}

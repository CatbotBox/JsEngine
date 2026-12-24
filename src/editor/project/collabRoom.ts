import type {NetworkLinkSettings, NetworkTransportAcceptor} from "../../engine/network";
import {NetworkRoom, roomAcceptor} from "../../engine/network/room";
import type {NetworkRoomApplication, NetworkRoomChatMessage, NetworkRoomJoinOptions, NetworkRoomSettings} from "../../engine/network/room";
import {FIRST_SCENE_ENTITY_ID} from "../../engine/scene/sceneDocument";
import {
    COLLAB_LINK_SETTINGS,
    COLLAB_PROTOCOL_VERSION,
    CollabRole,
    isCollabPresence,
    isCollabRequest,
    MAX_CHAT_TEXT_LENGTH,
    MAX_COLLAB_MESSAGE_BYTES,
    MAX_DISPLAY_NAME_LENGTH,
    MAX_RECORD_ID_ALLOCATION,
    REPLAY_FROM_THE_START,
} from "./collabProtocol";
import type {
    CollabAllocateRequest,
    CollabFileVersion,
    CollabGreeting,
    CollabMember,
    CollabNews,
    CollabOpenedRequest,
    CollabOperationRequest,
    CollabPresence,
    CollabRecordId,
    CollabRequest,
    CollabSavedRequest,
    CollabStampedOperation,
} from "./collabProtocol";
import type {UnsavedEdits} from "./projectFileUses";

export const VISITORS = "visitors";

export type CollabJoinOptions = Omit<NetworkRoomJoinOptions<CollabRole>, "groups"> & {readonly visitorIdOrNone?: string};

export interface CollabRoomOptions {
    readonly nowMs?: () => number;
    readonly replayPartBytes?: number;
    readonly linkSettings?: NetworkLinkSettings;
}

interface LoggedOperation {
    readonly stamped: CollabStampedOperation;
    readonly bytes: number;
}

interface SceneLog {
    base: CollabFileVersion | undefined;
    readonly earlierBases: Set<CollabFileVersion>;
    ops: LoggedOperation[];
    savedThroughSeq: number;
    nextRecordId: CollabRecordId;
}

export const GUEST_EDITS_REFUSED = "a read-only guest follows the session but cannot edit, save or create entities";
export const EDIT_TOO_LARGE = "an edit is too large to share";
export const REPLAY_PART_BYTES = 4 * 1024 * 1024;
export const LOST_MEMBERS_REJOIN_TIME_MS = 10 * 60 * 1000;

const LARGEST_ENVELOPE_BYTES = 64 * 1024;
const LARGEST_LOGGED_OPERATION_BYTES = MAX_COLLAB_MESSAGE_BYTES - LARGEST_ENVELOPE_BYTES;
const LINK_FRAME_KIND_BYTES = 1;
const BASE_KNOWN = true;
const BASE_UNKNOWN = false;
const NO_SEQ = 0;
const NO_GROUPS: readonly string[] = [];
const SMALLEST_ALLOCATION = 1;

const ROOM_SETTINGS: NetworkRoomSettings<CollabPresence, CollabRole> = {
    version: COLLAB_PROTOCOL_VERSION,
    roles: {editor: {defaultName: "Collaborator"}, guest: {defaultName: "Guest"}},
    noPresence: {activeScene: null, selection: [], unsavedFiles: []},
    isPresence: isCollabPresence,
    maxPayloadBytes: MAX_COLLAB_MESSAGE_BYTES - LINK_FRAME_KIND_BYTES,
    maxPresenceBytes: 256 * 1024,
    maxNameLength: MAX_DISPLAY_NAME_LENGTH,
    maxChatLength: MAX_CHAT_TEXT_LENGTH,
    rejoinTimeMs: LOST_MEMBERS_REJOIN_TIME_MS,
};

function encodedBytes(operation: CollabStampedOperation): number {
    return new TextEncoder().encode(JSON.stringify(operation)).length;
}

export class CollabRoom implements NetworkRoomApplication<CollabPresence, CollabRole, CollabRequest> {
    public readonly isBody = isCollabRequest;
    private readonly room: NetworkRoom<CollabPresence, CollabRole, CollabRequest, CollabNews>;
    private readonly scenes = new Map<string, SceneLog>();
    private seq = NO_SEQ;

    public constructor(private readonly options: CollabRoomOptions = {}) {
        this.room = new NetworkRoom(ROOM_SETTINGS, this, options.nowMs);
    }

    public get members(): readonly CollabMember[] {
        return this.room.members;
    }

    public get visitors(): readonly CollabMember[] {
        return this.room.membersOf(VISITORS);
    }

    public get memberCount(): number {
        return this.room.memberCount;
    }

    public get chatHistory(): readonly NetworkRoomChatMessage[] {
        return this.room.chatHistory;
    }

    public loggedOperationCount(path: string): number {
        return this.scenes.get(path)?.ops.length ?? 0;
    }

    public unsavedFilesOf({id, presence}: CollabMember): readonly string[] {
        const scenes = [...this.scenes].filter(([, {ops}]) => ops.some(({stamped}) => stamped.memberId === id)).map(([path]) => path);
        return [...new Set([...scenes, ...presence.unsavedFiles])];
    }

    public unsavedEditsIn(paths: Iterable<string>): UnsavedEdits[] {
        const members = this.members, present = new Map(members.map(member => [member.id, member]));
        return [...paths].flatMap(path => {
            const authors = (this.scenes.get(path)?.ops ?? []).map(({stamped}) => present.get(stamped.memberId));
            const holders = members.filter(({presence}) => presence.unsavedFiles.includes(path));
            return [...new Set([...authors, ...holders])].map(member => member === undefined ? {path} : {path, editorOrNone: {id: member.id, name: member.name}});
        });
    }

    public async changedOnDisk(paths: readonly string[], versionOf: (path: string) => Promise<CollabFileVersion | null>): Promise<void> {
        for (const path of paths) {
            const log = this.scenes.get(path), version = log === undefined ? null : await versionOf(path);
            if (version !== null) log?.earlierBases.delete(version);
        }
    }

    public visitorNameOrNone(visitorId: string): string | undefined {
        return this.room.membersOf(visitorId).at(0)?.name;
    }

    public acceptor({visitorIdOrNone, ...member}: CollabJoinOptions): NetworkTransportAcceptor {
        const groups = visitorIdOrNone === undefined ? NO_GROUPS : [VISITORS, visitorIdOrNone];
        return roomAcceptor(this.room, {...member, groups}, {settings: this.options.linkSettings ?? COLLAB_LINK_SETTINGS});
    }

    public refuseVisitors(reason: string): void {
        this.room.refuseGroup(VISITORS, reason);
    }

    public close(): void {
        this.room.close();
    }

    public greetingFor(): CollabGreeting {
        return {seq: this.seq};
    }

    public emptied(): void {
        this.scenes.clear();
    }

    public received(member: CollabMember, request: CollabRequest): void {
        if (member.role === CollabRole.Guest && request.type !== "opened") {
            this.room.refuse(member.id, GUEST_EDITS_REFUSED);
            return;
        }
        switch (request.type) {
            case "op":
                this.stamp(member, request);
                return;
            case "opened":
                this.answerOpened(member, request);
                return;
            case "saved":
                this.rebase(member, request);
                return;
            case "allocate":
                this.allocate(member, request);
                return;
        }
    }

    private stamp(member: CollabMember, {opId, path, op}: CollabOperationRequest): void {
        const stamped: CollabStampedOperation = {seq: this.seq + 1, memberId: member.id, opId, path, op};
        const bytes = encodedBytes(stamped);
        if (bytes > LARGEST_LOGGED_OPERATION_BYTES) {
            this.room.refuse(member.id, `${EDIT_TOO_LARGE}: it takes ${bytes} bytes, above the ${LARGEST_LOGGED_OPERATION_BYTES} an edit may take`);
            return;
        }
        this.seq = stamped.seq;
        this.logOf(path).ops.push({stamped, bytes});
        this.room.broadcast({type: "op", ...stamped});
    }

    private answerOpened(member: CollabMember, request: CollabOpenedRequest): void {
        const {path, version} = request;
        const steers = member.role === CollabRole.Editor;
        const log = this.scenes.get(path) ?? (steers ? this.logOf(path) : undefined);
        if (log !== undefined && steers) log.base ??= version;
        if (log === undefined || log.base === undefined || log.base === version) {
            this.replay(member, request, log, BASE_KNOWN);
            return;
        }
        if (log.earlierBases.has(version)) {
            this.room.send(member.id, {type: "replayStale", path, version});
            return;
        }
        if (log.ops.length > 0) {
            this.replay(member, request, log, BASE_UNKNOWN);
            return;
        }
        if (steers) {
            log.earlierBases.add(log.base);
            log.base = version;
        }
        this.replay(member, request, log, BASE_KNOWN);
    }

    private replay(member: CollabMember, {path, version, afterSeq: askedAfterSeq}: CollabOpenedRequest, log: SceneLog | undefined, known: boolean): void {
        const afterSeq = askedAfterSeq < (log?.savedThroughSeq ?? NO_SEQ) ? REPLAY_FROM_THE_START : askedAfterSeq;
        const left = (log?.ops ?? []).filter(({stamped}) => stamped.seq > afterSeq);
        const mostBytes = this.options.replayPartBytes ?? REPLAY_PART_BYTES;
        const ops: CollabStampedOperation[] = [];
        let partBytes = 0;
        for (const {stamped, bytes} of left) {
            if (ops.length > 0 && partBytes + bytes > mostBytes) break;
            ops.push(stamped);
            partBytes += bytes;
        }
        this.room.send(member.id, {type: "replay", path, version, known, afterSeq, ops, complete: ops.length === left.length});
    }

    private rebase(member: CollabMember, {path, version, throughSeq}: CollabSavedRequest): void {
        const log = this.logOf(path);
        if (log.base !== undefined && log.base !== version) log.earlierBases.add(log.base);
        log.earlierBases.delete(version);
        log.base = version;
        log.savedThroughSeq = Math.max(log.savedThroughSeq, Math.min(throughSeq, this.seq));
        log.ops = log.ops.filter(({stamped}) => stamped.seq > throughSeq);
        this.room.broadcast({type: "saved", seq: ++this.seq, memberId: member.id, path, version, throughSeq});
    }

    private allocate(member: CollabMember, {path, requestId, count: askedCount, floor}: CollabAllocateRequest): void {
        const log = this.logOf(path);
        const count = Math.min(Math.max(askedCount, SMALLEST_ALLOCATION), MAX_RECORD_ID_ALLOCATION);
        const first = Math.max(log.nextRecordId, floor + 1, FIRST_SCENE_ENTITY_ID);
        log.nextRecordId = first + count;
        this.room.send(member.id, {type: "allocated", requestId, first, count});
    }

    private logOf(path: string): SceneLog {
        let log = this.scenes.get(path);
        if (log === undefined) this.scenes.set(path, log = {base: undefined, earlierBases: new Set(), ops: [], savedThroughSeq: NO_SEQ, nextRecordId: FIRST_SCENE_ENTITY_ID});
        return log;
    }
}

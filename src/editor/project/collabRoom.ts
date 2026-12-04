import {FIRST_SCENE_ENTITY_ID} from "../../engine/scene/sceneDocument";
import {CHAT_HISTORY_LENGTH, COLLAB_MEMBER_COLORS, COLLAB_PROTOCOL_VERSION, CollabRole, isCollabClientMessage, MAX_DISPLAY_NAME_LENGTH, MAX_RECORD_ID_ALLOCATION, sendableChatText} from "./collabProtocol";
import type {
    CollabAllocateMessage,
    CollabChatMessage,
    CollabClientMessage,
    CollabFileVersion,
    CollabMember,
    CollabMemberId,
    CollabOpenedMessage,
    CollabOperationMessage,
    CollabPresence,
    CollabRecordId,
    CollabSavedMessage,
    CollabServerMessage,
    CollabStampedOperation,
} from "./collabProtocol";

export interface CollabPeer {
    send(message: CollabServerMessage): void;
    close(reason: string): void;
}

export interface CollabMembership {
    receive(message: unknown): void;
    leave(): void;
}

export interface CollabJoinOptions {
    readonly defaultName?: string;
    readonly role?: CollabRole;
}

export interface CollabSessionJoin {
    readonly room: CollabRoom;
    readonly options: CollabJoinOptions;
}

interface RoomMember {
    readonly id: CollabMemberId;
    readonly peer: CollabPeer;
    readonly defaultName: string | undefined;
    readonly role: CollabRole;
    joined: boolean;
    left: boolean;
    name: string;
    colorIndex: number;
    presence: CollabPresence;
}

interface SceneLog {
    base: CollabFileVersion | undefined;
    readonly earlierBases: Set<CollabFileVersion>;
    ops: CollabStampedOperation[];
    nextRecordId: CollabRecordId;
}

export const MALFORMED_MESSAGE = "malformed collaboration message";
export const NOT_JOINED = "send join before anything else";
export const UNSUPPORTED_VERSION = "this project server speaks another collaboration protocol version; update the editor";
export const ROOM_CLOSED = "the project server closed the collaboration session";
export const GUEST_EDITS_REFUSED = "a read-only guest follows the session but cannot edit, save or create entities";

const NO_PRESENCE: CollabPresence = {activeScene: null, selection: []};
const FIRST_MEMBER_ID = 1;
const FIRST_SEQ = 0;
const FIRST_CHAT_ID = 1;
const DEFAULT_NAME_PREFIXES: Readonly<Record<CollabRole, string>> = {editor: "Collaborator", guest: "Guest"};
const GUEST_REFUSED_MESSAGES: ReadonlySet<CollabClientMessage["type"]> = new Set<CollabClientMessage["type"]>(["op", "saved", "allocate"]);
const FIRST_DUPLICATE_SUFFIX = 2;
const SMALLEST_ALLOCATION = 1;

function closeQuietly(peer: CollabPeer, reason: string): void {
    try {
        peer.close(reason);
    } catch {
        return;
    }
}

function trimmedOrNone(name: string | null | undefined): string | undefined {
    const trimmed = name?.trim() ?? "";
    return trimmed.length === 0 ? undefined : trimmed;
}

export class CollabRoom {
    private readonly members = new Map<CollabMemberId, RoomMember>();
    private readonly scenes = new Map<string, SceneLog>();
    private readonly chatMessages: CollabChatMessage[] = [];
    private nextMemberId = FIRST_MEMBER_ID;
    private nextChatId = FIRST_CHAT_ID;
    private seq = FIRST_SEQ;
    private closed = false;

    public constructor(private readonly nowMs: () => number = Date.now) {
    }

    public get chatHistory(): readonly CollabChatMessage[] {
        return this.chatMessages;
    }

    public get memberCount(): number {
        return [...this.members.values()].filter(member => member.joined).length;
    }

    public get currentSeq(): number {
        return this.seq;
    }

    public loggedOperationCount(path: string): number {
        return this.scenes.get(path)?.ops.length ?? 0;
    }

    public join(peer: CollabPeer, options: CollabJoinOptions = {}): CollabMembership {
        const role = options.role ?? CollabRole.Editor;
        const member: RoomMember = {id: this.nextMemberId++, peer, defaultName: trimmedOrNone(options.defaultName), role, joined: false, left: false, name: "", colorIndex: 0, presence: NO_PRESENCE};
        if (this.closed) {
            this.refuse(member, ROOM_CLOSED);
            return {receive: () => undefined, leave: () => undefined};
        }
        this.members.set(member.id, member);
        return {
            receive: message => this.receive(member, message),
            leave: () => this.leave(member),
        };
    }

    public close(): void {
        this.closed = true;
        for (const member of [...this.members.values()]) this.refuse(member, ROOM_CLOSED);
        this.scenes.clear();
        this.chatMessages.length = 0;
    }

    private receive(member: RoomMember, message: unknown): void {
        if (member.left) return;
        if (!isCollabClientMessage(message)) {
            this.refuse(member, MALFORMED_MESSAGE);
            return;
        }
        if (!member.joined && message.type !== "join") {
            this.refuse(member, NOT_JOINED);
            return;
        }
        if (member.role === CollabRole.Guest && GUEST_REFUSED_MESSAGES.has(message.type)) {
            this.refuse(member, GUEST_EDITS_REFUSED);
            return;
        }
        this.handle(member, message);
    }

    private handle(member: RoomMember, message: CollabClientMessage): void {
        switch (message.type) {
            case "join":
                this.admit(member, message.version, message.name);
                return;
            case "presence":
                member.presence = message.presence;
                this.broadcastMembers();
                return;
            case "op":
                this.stamp(member, message);
                return;
            case "opened":
                this.answerOpened(member, message);
                return;
            case "saved":
                this.rebase(member, message);
                return;
            case "allocate":
                this.allocate(member, message);
                return;
            case "rename":
                this.rename(member, message.name);
                return;
            case "chat":
                this.chat(member, message.text);
                return;
        }
    }

    private nameFor(member: RoomMember, requestedName: string | null): string {
        return this.uniqueName(member, trimmedOrNone(requestedName)?.slice(0, MAX_DISPLAY_NAME_LENGTH) ?? member.defaultName ?? `${DEFAULT_NAME_PREFIXES[member.role]} ${member.id}`);
    }

    private chat(member: RoomMember, typed: string): void {
        const text = sendableChatText(typed);
        if (text === undefined) return;
        const message: CollabChatMessage = {id: this.nextChatId++, memberId: member.id, name: member.name, color: COLLAB_MEMBER_COLORS[member.colorIndex], text, timeMs: this.nowMs()};
        this.chatMessages.push(message);
        if (this.chatMessages.length > CHAT_HISTORY_LENGTH) this.chatMessages.splice(0, this.chatMessages.length - CHAT_HISTORY_LENGTH);
        this.broadcast({type: "chat", message});
    }

    private rename(member: RoomMember, requestedName: string | null): void {
        const name = this.nameFor(member, requestedName);
        if (name === member.name) return;
        member.name = name;
        this.broadcastMembers();
    }

    private admit(member: RoomMember, version: number, requestedName: string | null): void {
        if (version !== COLLAB_PROTOCOL_VERSION) {
            this.refuse(member, UNSUPPORTED_VERSION);
            return;
        }
        if (member.joined) return;
        member.name = this.nameFor(member, requestedName);
        member.colorIndex = this.freeColorIndex(member.id);
        member.joined = true;
        this.send(member, {type: "welcome", memberId: member.id, seq: this.seq, chat: [...this.chatMessages]});
        this.broadcastMembers();
    }

    private stamp(member: RoomMember, message: CollabOperationMessage): void {
        const stamped: CollabStampedOperation = {seq: ++this.seq, memberId: member.id, opId: message.opId, path: message.path, op: message.op};
        this.logOf(message.path).ops.push(stamped);
        this.broadcast({type: "op", ...stamped});
    }

    private answerOpened(member: RoomMember, message: CollabOpenedMessage): void {
        const {path, version} = message;
        const log = this.scenes.get(path);
        if (log === undefined || log.base === undefined || log.base === version) {
            const adopted = log ?? this.logOf(path);
            adopted.base = version;
            this.send(member, {type: "replay", path, ops: [...adopted.ops]});
            return;
        }
        if (log.earlierBases.has(version)) {
            this.send(member, {type: "replayStale", path});
            return;
        }
        if (log.ops.length === 0) {
            log.earlierBases.add(log.base);
            log.base = version;
            this.send(member, {type: "replay", path, ops: []});
            return;
        }
        this.send(member, {type: "replayUnknown", path, ops: [...log.ops]});
    }

    private rebase(member: RoomMember, message: CollabSavedMessage): void {
        const {path, version, throughSeq} = message;
        const log = this.logOf(path);
        if (log.base !== undefined && log.base !== version) log.earlierBases.add(log.base);
        log.earlierBases.delete(version);
        log.base = version;
        log.ops = log.ops.filter(op => op.seq > throughSeq);
        this.broadcast({type: "saved", seq: ++this.seq, memberId: member.id, path, version, throughSeq});
    }

    private allocate(member: RoomMember, message: CollabAllocateMessage): void {
        const log = this.logOf(message.path);
        const count = Math.min(Math.max(message.count, SMALLEST_ALLOCATION), MAX_RECORD_ID_ALLOCATION);
        const first = Math.max(log.nextRecordId, message.floor + 1, FIRST_SCENE_ENTITY_ID);
        log.nextRecordId = first + count;
        this.send(member, {type: "allocated", requestId: message.requestId, first, count});
    }

    private logOf(path: string): SceneLog {
        let log = this.scenes.get(path);
        if (log === undefined) this.scenes.set(path, log = {base: undefined, earlierBases: new Set(), ops: [], nextRecordId: FIRST_SCENE_ENTITY_ID});
        return log;
    }

    private leave(member: RoomMember): void {
        if (member.left) return;
        member.left = true;
        this.members.delete(member.id);
        if (member.joined) this.broadcastMembers();
        if (this.memberCount > 0) return;
        this.scenes.clear();
        this.chatMessages.length = 0;
    }

    private refuse(member: RoomMember, reason: string): void {
        this.send(member, {type: "refused", reason});
        this.leave(member);
        closeQuietly(member.peer, reason);
    }

    private uniqueName(named: RoomMember, base: string): string {
        const taken = new Set([...this.members.values()].filter(member => member.joined && member !== named).map(member => member.name));
        if (!taken.has(base)) return base;
        let suffix = FIRST_DUPLICATE_SUFFIX;
        while (taken.has(`${base} (${suffix})`)) suffix++;
        return `${base} (${suffix})`;
    }

    private freeColorIndex(memberId: CollabMemberId): number {
        const used = new Set([...this.members.values()].filter(member => member.joined).map(member => member.colorIndex));
        const free = COLLAB_MEMBER_COLORS.findIndex((_, index) => !used.has(index));
        return free >= 0 ? free : memberId % COLLAB_MEMBER_COLORS.length;
    }

    private memberViews(): CollabMember[] {
        return [...this.members.values()].filter(member => member.joined).map(member => ({
            id: member.id,
            name: member.name,
            color: COLLAB_MEMBER_COLORS[member.colorIndex],
            role: member.role,
            activeScene: member.presence.activeScene,
            selection: member.presence.selection,
        }));
    }

    private broadcastMembers(): void {
        this.broadcast({type: "members", members: this.memberViews()});
    }

    private broadcast(message: CollabServerMessage): void {
        for (const member of [...this.members.values()]) if (member.joined) this.send(member, message);
    }

    private send(member: RoomMember, message: CollabServerMessage): void {
        if (member.left) return;
        try {
            member.peer.send(message);
        } catch {
            this.leave(member);
        }
    }
}

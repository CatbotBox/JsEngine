import {errorText} from "../../debugging/errorText";
import {Color} from "../../rendering/color";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "../networkLink";
import {DEFAULT_CHAT_HISTORY_LENGTH, decodedClientMessage, encodedRoomMessage, NETWORK_ROOM_VERSION, randomRoomKey} from "./networkRoomMessages";
import type {
    Check,
    NetworkRoomChatMessage,
    NetworkRoomClientMessage,
    NetworkRoomColor,
    NetworkRoomMember,
    NetworkRoomMemberId,
    NetworkRoomServerMessage,
} from "./networkRoomMessages";

export interface NetworkRoomPeer {
    send(payload: Uint8Array): void;
    close(): void;
}

export interface NetworkRoomMembership {
    receive(payload: Uint8Array): void;
    leave(): void;
    lost(): void;
}

export interface NetworkRoomJoinOptions<Role extends string> {
    readonly role: Role;
    readonly defaultName?: string;
    readonly groups?: readonly string[];
}

export interface NetworkRoomRoleSettings {
    readonly defaultName: string;
}

export interface NetworkRoomSettings<Presence, Role extends string> {
    readonly version: number;
    readonly roles: Readonly<Record<Role, NetworkRoomRoleSettings>>;
    readonly noPresence: Presence;
    readonly isPresence: Check<Presence>;
    readonly colors?: readonly NetworkRoomColor[];
    readonly maxPayloadBytes?: number;
    readonly maxMembers?: number;
    readonly maxPresenceBytes?: number;
    readonly maxNameLength?: number;
    readonly maxChatLength?: number;
    readonly chatHistoryLength?: number;
    readonly rejoinTimeMs?: number;
}

export interface NetworkRoomApplication<Presence, Role extends string, Received> {
    readonly isBody: Check<Received>;
    received(member: NetworkRoomMember<Presence, Role>, body: Received): void;
    greetingFor?(member: NetworkRoomMember<Presence, Role>): unknown;
    emptied?(): void;
}

interface JoinedOrJoining<Presence, Role extends string> {
    readonly id: NetworkRoomMemberId;
    readonly peer: NetworkRoomPeer;
    readonly role: Role;
    readonly defaultName: string;
    readonly groups: readonly string[];
    key: string;
    joined: boolean;
    left: boolean;
    name: string;
    color: NetworkRoomColor;
    presence: Presence;
}

const RED = Color.hex("#e5484d");
const GREEN = Color.hex("#30a46c");
const BLUE = Color.hex("#0090ff");
const ORANGE = Color.hex("#f76b15");
const PURPLE = Color.hex("#8e4ec6");
const TEAL = Color.hex("#12a594");
const PINK = Color.hex("#d6409f");
const AMBER = Color.hex("#ffb224");

export const DEFAULT_ROOM_COLORS: readonly NetworkRoomColor[] = [BLUE, ORANGE, GREEN, PURPLE, RED, TEAL, PINK, AMBER];
export const DEFAULT_MAX_MEMBERS = 32;
export const DEFAULT_MAX_PRESENCE_BYTES = 4096;
export const DEFAULT_MAX_NAME_LENGTH = 40;
export const DEFAULT_MAX_CHAT_LENGTH = 500;
export const MALFORMED_ROOM_MESSAGE = "the room does not understand that message";
export const JOIN_FIRST = "join the room before sending anything else";
export const ROOM_CLOSED = "the room closed";
export const ROOM_FULL = "the room is full";
export const REPLACED_BY_REJOINING = "joined again over another connection";

export const GREETING_TOO_LARGE = "the room's greeting does not fit in a message";

const FRAME_AND_MESSAGE_KIND_BYTES = 2;
const LARGEST_ENTRY_OVERHEAD_BYTES = 512;
const LARGEST_UTF8_BYTES_PER_UNIT = 3;
const NO_REJOIN_TIME_MS = 0;
const FIRST_ID = 1;
const FIRST_DUPLICATE_SUFFIX = 2;
const NOT_JOINED_KEY = "";
const NO_GROUPS: readonly string[] = [];
const UNPRINTABLE = /[\p{Cc}\p{Cs}]/gu;
const NOT_A_MEMBER: NetworkRoomMembership = {receive: () => undefined, leave: () => undefined, lost: () => undefined};

function printable(text: string, maxLength: number): string {
    return text.trim().slice(0, maxLength).replace(UNPRINTABLE, " ").trim();
}

function versionRefusal(asked: string, spoken: string): string {
    return `the room speaks version ${spoken} of its messages and this member version ${asked}; both sides need the same version`;
}

export class NetworkRoom<Presence, Role extends string, Received = never, Sent = Received> {
    private readonly present = new Map<NetworkRoomMemberId, JoinedOrJoining<Presence, Role>>();
    private readonly lostAtMs = new Map<string, number>();
    private readonly chatMessages: NetworkRoomChatMessage[] = [];
    private readonly colors: readonly NetworkRoomColor[];
    private readonly maxPayloadBytes: number;
    private readonly maxPresenceBytes: number;
    private readonly maxNameLength: number;
    private readonly maxChatLength: number;
    private readonly maxMembers: number;
    private readonly chatHistoryLength: number;
    private readonly rejoinTimeMs: number;
    private holdsLeftovers = false;
    private roomId = randomRoomKey();
    private nextMemberId = FIRST_ID;
    private nextChatId = FIRST_ID;
    private closed = false;

    public constructor(
        private readonly settings: NetworkRoomSettings<Presence, Role>,
        private readonly application?: NetworkRoomApplication<Presence, Role, Received>,
        private readonly nowMs: () => number = Date.now,
    ) {
        this.colors = settings.colors ?? DEFAULT_ROOM_COLORS;
        this.maxPayloadBytes = settings.maxPayloadBytes ?? DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes - FRAME_AND_MESSAGE_KIND_BYTES;
        this.maxPresenceBytes = settings.maxPresenceBytes ?? DEFAULT_MAX_PRESENCE_BYTES;
        this.maxNameLength = settings.maxNameLength ?? DEFAULT_MAX_NAME_LENGTH;
        this.maxChatLength = settings.maxChatLength ?? DEFAULT_MAX_CHAT_LENGTH;
        this.maxMembers = settings.maxMembers ?? DEFAULT_MAX_MEMBERS;
        this.chatHistoryLength = settings.chatHistoryLength ?? DEFAULT_CHAT_HISTORY_LENGTH;
        this.rejoinTimeMs = settings.rejoinTimeMs ?? NO_REJOIN_TIME_MS;
        const largestMembers = this.maxMembers * (this.maxPresenceBytes + LARGEST_ENTRY_OVERHEAD_BYTES);
        const largestChat = this.chatHistoryLength * (this.maxChatLength * LARGEST_UTF8_BYTES_PER_UNIT + LARGEST_ENTRY_OVERHEAD_BYTES);
        if (Math.max(largestMembers, largestChat) <= this.maxPayloadBytes) return;
        throw new Error(`a full room's member list takes up to ${largestMembers} bytes and its chat ${largestChat}, above the ${this.maxPayloadBytes}-byte message cap`);
    }

    public get members(): readonly NetworkRoomMember<Presence, Role>[] {
        return this.joinedMembers().map(member => this.viewOf(member));
    }

    public get memberCount(): number {
        return this.joinedMembers().length;
    }

    public get chatHistory(): readonly NetworkRoomChatMessage[] {
        return this.chatMessages;
    }

    public membersOf(group: string): readonly NetworkRoomMember<Presence, Role>[] {
        return this.joinedMembers().filter(member => member.groups.includes(group)).map(member => this.viewOf(member));
    }

    public join(peer: NetworkRoomPeer, {role, defaultName, groups = NO_GROUPS}: NetworkRoomJoinOptions<Role>): NetworkRoomMembership {
        const id = this.nextMemberId++;
        const ownName = printable(defaultName ?? "", this.maxNameLength);
        const member: JoinedOrJoining<Presence, Role> = {
            id, peer, role, defaultName: ownName.length > 0 ? ownName : `${this.settings.roles[role].defaultName} ${id}`,
            groups, key: NOT_JOINED_KEY, joined: false, left: false, name: "", color: this.colors[0], presence: this.settings.noPresence,
        };
        if (this.closed) {
            this.refuseMember(member, ROOM_CLOSED);
            return NOT_A_MEMBER;
        }
        this.present.set(id, member);
        return {receive: payload => this.receive(member, payload), leave: () => this.leave(member), lost: () => this.lose(member)};
    }

    public send(memberId: NetworkRoomMemberId, body: Sent): boolean {
        const member = this.present.get(memberId);
        return member !== undefined && member.joined && this.sendTo(member, {type: "application", body});
    }

    public broadcast(body: Sent): boolean {
        return this.sendToAll({type: "application", body});
    }

    public refuse(memberId: NetworkRoomMemberId, reason: string): void {
        const member = this.present.get(memberId);
        if (member !== undefined) this.refuseMember(member, reason);
    }

    public refuseGroup(group: string, reason: string): void {
        for (const member of [...this.present.values()]) if (member.groups.includes(group)) this.refuseMember(member, reason);
    }

    public close(reason: string = ROOM_CLOSED): void {
        this.closed = true;
        for (const member of [...this.present.values()]) this.refuseMember(member, reason);
        this.empty();
    }

    private receive(member: JoinedOrJoining<Presence, Role>, payload: Uint8Array): void {
        if (member.left) return;
        const message = decodedClientMessage<Presence, Received>(payload, {
            isPresence: this.settings.isPresence,
            isBody: (value): value is Received => this.application !== undefined && this.application.isBody(value),
        });
        if (message === undefined) {
            this.refuseMember(member, MALFORMED_ROOM_MESSAGE);
            return;
        }
        if (!member.joined && message.type !== "join") {
            this.refuseMember(member, JOIN_FIRST);
            return;
        }
        try {
            this.handle(member, message);
        } catch (error) {
            this.refuseMember(member, `the room could not handle a message: ${errorText(error)}`);
        }
    }

    private handle(member: JoinedOrJoining<Presence, Role>, message: NetworkRoomClientMessage<Presence, Received>): void {
        switch (message.type) {
            case "join":
                this.admit(member, message);
                return;
            case "presence":
                this.changePresence(member, message.presence);
                return;
            case "rename":
                this.rename(member, message.name);
                return;
            case "chat":
                this.say(member, message.text);
                return;
            case "application":
                this.application?.received(this.viewOf(member), message.body);
                return;
        }
    }

    private admit(member: JoinedOrJoining<Presence, Role>, asked: {readonly roomVersion: number; readonly version: number; readonly name: string | null; readonly key: string}): void {
        if (member.joined) return;
        if (asked.roomVersion !== NETWORK_ROOM_VERSION || asked.version !== this.settings.version) {
            this.refuseMember(member, versionRefusal(`${asked.roomVersion}.${asked.version}`, `${NETWORK_ROOM_VERSION}.${this.settings.version}`));
            return;
        }
        const formerOrNone = this.joinedMembers().find(other => other.key === asked.key);
        if (formerOrNone === undefined && this.memberCount >= this.maxMembers) {
            this.refuseMember(member, ROOM_FULL);
            return;
        }
        if (this.holdsLeftovers && !this.waitsForLostMembers()) this.empty();
        this.holdsLeftovers = false;
        this.lostAtMs.delete(asked.key);
        if (formerOrNone !== undefined) this.dismiss(formerOrNone, REPLACED_BY_REJOINING);
        member.key = asked.key;
        member.name = this.nameFor(member, asked.name);
        member.color = formerOrNone?.color ?? this.freeColor(member.id);
        member.joined = true;
        const greeting = this.application?.greetingFor?.(this.viewOf(member)) ?? null;
        if (this.sendTo(member, {type: "welcome", roomId: this.roomId, memberId: member.id, chat: this.chatMessages, greeting})) this.announceMembers();
        else this.refuseMember(member, GREETING_TOO_LARGE);
    }

    private changePresence(member: JoinedOrJoining<Presence, Role>, presence: Presence): void {
        if (new TextEncoder().encode(JSON.stringify(presence)).length > this.maxPresenceBytes) {
            this.refuseMember(member, MALFORMED_ROOM_MESSAGE);
            return;
        }
        member.presence = presence;
        this.announceMembers();
    }

    private rename(member: JoinedOrJoining<Presence, Role>, askedName: string | null): void {
        const name = this.nameFor(member, askedName);
        if (name === member.name) return;
        member.name = name;
        this.announceMembers();
    }

    private say(member: JoinedOrJoining<Presence, Role>, typed: string): void {
        const text = printable(typed, this.maxChatLength);
        if (text.length === 0) return;
        const message: NetworkRoomChatMessage = {id: this.nextChatId++, memberId: member.id, name: member.name, color: member.color, text, timeMs: this.nowMs()};
        this.chatMessages.push(message);
        if (this.chatMessages.length > this.chatHistoryLength) this.chatMessages.splice(0, this.chatMessages.length - this.chatHistoryLength);
        this.sendToAll({type: "chat", message});
    }

    private leave(member: JoinedOrJoining<Presence, Role>): void {
        if (member.left) return;
        member.left = true;
        this.present.delete(member.id);
        if (!member.joined) return;
        this.announceMembers();
        if (this.memberCount > 0) return;
        if (this.waitsForLostMembers()) this.holdsLeftovers = true;
        else this.empty();
    }

    private lose(member: JoinedOrJoining<Presence, Role>): void {
        if (member.left) return;
        if (member.joined) this.rememberLost(member.key);
        this.leave(member);
    }

    private waitsForLostMembers(): boolean {
        const longestAgoMs = this.nowMs() - this.rejoinTimeMs;
        return [...this.lostAtMs.values()].some(lostAtMs => lostAtMs > longestAgoMs);
    }

    private rememberLost(key: string): void {
        this.lostAtMs.set(key, this.nowMs());
        const [earliestKey] = this.lostAtMs.keys();
        if (this.lostAtMs.size > this.maxMembers) this.lostAtMs.delete(earliestKey);
    }

    private empty(): void {
        this.holdsLeftovers = false;
        this.lostAtMs.clear();
        this.roomId = randomRoomKey();
        this.chatMessages.length = 0;
        this.application?.emptied?.();
    }

    private refuseMember(member: JoinedOrJoining<Presence, Role>, reason: string): void {
        this.sendTo(member, {type: "refused", reason});
        this.leave(member);
        this.disconnect(member);
    }

    private dismiss(member: JoinedOrJoining<Presence, Role>, reason: string): void {
        this.sendTo(member, {type: "refused", reason});
        member.left = true;
        this.present.delete(member.id);
        this.disconnect(member);
    }

    private disconnect(member: JoinedOrJoining<Presence, Role>): void {
        try {
            member.peer.close();
        } catch {
            return;
        }
    }

    private joinedMembers(): JoinedOrJoining<Presence, Role>[] {
        return [...this.present.values()].filter(member => member.joined);
    }

    private viewOf({id, name, color, role, presence}: JoinedOrJoining<Presence, Role>): NetworkRoomMember<Presence, Role> {
        return {id, name, color, role, presence};
    }

    private nameFor(member: JoinedOrJoining<Presence, Role>, askedName: string | null): string {
        const asked = printable(askedName ?? "", this.maxNameLength);
        const base = asked.length > 0 ? asked : member.defaultName;
        const taken = new Set(this.joinedMembers().filter(other => other !== member).map(other => other.name));
        if (!taken.has(base)) return base;
        let suffix = FIRST_DUPLICATE_SUFFIX;
        while (taken.has(`${base} (${suffix})`)) suffix++;
        return `${base} (${suffix})`;
    }

    private freeColor(memberId: NetworkRoomMemberId): NetworkRoomColor {
        const used = new Set(this.joinedMembers().map(member => member.color));
        return this.colors.find(color => !used.has(color)) ?? this.colors[memberId % this.colors.length];
    }

    private announceMembers(): void {
        this.sendToAll({type: "members", members: this.members});
    }

    private fitting(message: NetworkRoomServerMessage<Presence, Role, Sent, unknown>): Uint8Array | undefined {
        try {
            const payload = encodedRoomMessage(message);
            return payload.length <= this.maxPayloadBytes ? payload : undefined;
        } catch {
            return undefined;
        }
    }

    private sendToAll(message: NetworkRoomServerMessage<Presence, Role, Sent, unknown>): boolean {
        const payload = this.fitting(message);
        if (payload === undefined) return false;
        for (const member of this.joinedMembers()) this.deliver(member, payload);
        return true;
    }

    private sendTo(member: JoinedOrJoining<Presence, Role>, message: NetworkRoomServerMessage<Presence, Role, Sent, unknown>): boolean {
        const payload = this.fitting(message);
        if (payload === undefined) return false;
        this.deliver(member, payload);
        return true;
    }

    private deliver(member: JoinedOrJoining<Presence, Role>, payload: Uint8Array): void {
        if (member.left) return;
        try {
            member.peer.send(payload);
        } catch {
            this.lose(member);
        }
    }
}

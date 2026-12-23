import {DEFAULT_CHAT_HISTORY_LENGTH, decodedServerMessage, encodedRoomMessage, NETWORK_ROOM_VERSION, randomRoomKey} from "./networkRoomMessages";
import type {Check, NetworkRoomChatMessage, NetworkRoomClientMessage, NetworkRoomMember, NetworkRoomMemberId, NetworkRoomServerChecks} from "./networkRoomMessages";
import type {NetworkRoomPeer} from "./networkRoom";

export interface NetworkRoomClientSettings<Presence, Role extends string, Received, Greeting> {
    readonly version: number;
    readonly name: string | null;
    readonly isPresence: Check<Presence>;
    readonly isRole: Check<Role>;
    readonly isBody?: Check<Received>;
    readonly isGreeting?: Check<Greeting>;
    readonly chatHistoryLength?: number;
}

export const NetworkRoomArrival = {
    ToNewRoom: "toNewRoom",
    ToSameRoom: "toSameRoom",
} as const;

export type NetworkRoomArrival = typeof NetworkRoomArrival[keyof typeof NetworkRoomArrival];

export interface NetworkRoomClientHandlers<Received, Greeting> {
    joined?(greeting: Greeting, arrival: NetworkRoomArrival): void;
    membersChanged?(): void;
    chatChanged?(): void;
    received?(body: Received): void;
    refused?(reason: string): void;
}

export interface NetworkRoomClientConnection {
    receive(payload: Uint8Array): void;
    lost(): void;
}

export const MALFORMED_ROOM_ANSWER = "the room sent a message this side does not understand";

const NONE_UNREAD = 0;
const NOTHING_SENT = "";

function isAnything(value: unknown): value is never {
    return value !== undefined;
}

function isNothing(value: unknown): value is never {
    return value === undefined;
}

export class NetworkRoomClient<Presence, Role extends string, Received = never, Greeting = unknown, Sent = Received> {
    public members: readonly NetworkRoomMember<Presence, Role>[] = [];
    public chat: readonly NetworkRoomChatMessage[] = [];
    public unreadChat = NONE_UNREAD;
    public selfIdOrNone: NetworkRoomMemberId | undefined;
    private readonly key = randomRoomKey();
    private roomIdOrNone: string | undefined;
    private readonly ownIds = new Set<NetworkRoomMemberId>();
    private readonly checks: NetworkRoomServerChecks<Presence, Role, Received, Greeting>;
    private readonly chatHistoryLength: number;
    private peer: NetworkRoomPeer | undefined;
    private name: string | null;
    private presence: Presence | undefined;
    private sentPresence = NOTHING_SENT;
    private hasJoined = false;

    public constructor(private readonly settings: NetworkRoomClientSettings<Presence, Role, Received, Greeting>, private readonly handlers: NetworkRoomClientHandlers<Received, Greeting> = {}) {
        this.name = settings.name;
        this.chatHistoryLength = settings.chatHistoryLength ?? DEFAULT_CHAT_HISTORY_LENGTH;
        this.checks = {isPresence: settings.isPresence, isRole: settings.isRole, isBody: settings.isBody ?? isNothing, isGreeting: settings.isGreeting ?? isAnything};
    }

    public get joined(): boolean {
        return this.hasJoined;
    }

    public isOwn(memberId: NetworkRoomMemberId): boolean {
        return this.ownIds.has(memberId);
    }

    public connected(peer: NetworkRoomPeer): NetworkRoomClientConnection {
        this.peer?.close();
        this.disconnected();
        this.peer = peer;
        this.post({type: "join", roomVersion: NETWORK_ROOM_VERSION, version: this.settings.version, name: this.name, key: this.key});
        return {
            receive: payload => {
                if (this.peer === peer) this.receive(payload);
            },
            lost: () => {
                if (this.peer === peer) this.disconnected();
            },
        };
    }

    public disconnected(): void {
        this.peer = undefined;
        this.hasJoined = false;
        this.sentPresence = NOTHING_SENT;
        if (this.members.length === 0) return;
        this.members = [];
        this.handlers.membersChanged?.();
    }

    public rename(name: string | null): void {
        this.name = name;
        if (this.hasJoined) this.post({type: "rename", name});
    }

    public say(text: string): boolean {
        if (!this.hasJoined || text.trim().length === 0) return false;
        this.post({type: "chat", text});
        return true;
    }

    public markChatRead(): void {
        if (this.unreadChat === NONE_UNREAD) return;
        this.unreadChat = NONE_UNREAD;
        this.handlers.chatChanged?.();
    }

    public forgetChat(): void {
        if (this.chat.length === 0 && this.unreadChat === NONE_UNREAD) return;
        this.chat = [];
        this.unreadChat = NONE_UNREAD;
        this.handlers.chatChanged?.();
    }

    public setPresence(presence: Presence): void {
        this.presence = presence;
        this.sendPresence();
    }

    public send(body: Sent): void {
        if (this.hasJoined) this.post({type: "application", body});
    }

    private receive(payload: Uint8Array): void {
        const message = decodedServerMessage(payload, this.checks);
        if (message === undefined) {
            this.refused(MALFORMED_ROOM_ANSWER);
            return;
        }
        switch (message.type) {
            case "welcome": {
                this.hasJoined = true;
                const arrival = message.roomId === this.roomIdOrNone ? NetworkRoomArrival.ToSameRoom : NetworkRoomArrival.ToNewRoom;
                if (arrival === NetworkRoomArrival.ToNewRoom) this.ownIds.clear();
                this.roomIdOrNone = message.roomId;
                this.selfIdOrNone = message.memberId;
                this.ownIds.add(message.memberId);
                this.chat = message.chat;
                this.handlers.chatChanged?.();
                this.sendPresence();
                this.handlers.joined?.(message.greeting, arrival);
                return;
            }
            case "members":
                this.members = message.members;
                this.handlers.membersChanged?.();
                return;
            case "chat":
                this.heard(message.message);
                return;
            case "application":
                this.handlers.received?.(message.body);
                return;
            case "refused":
                this.refused(message.reason);
                return;
        }
    }

    private sendPresence(): void {
        if (!this.hasJoined || this.presence === undefined) return;
        const text = JSON.stringify(this.presence);
        if (text === this.sentPresence) return;
        this.sentPresence = text;
        this.post({type: "presence", presence: this.presence});
    }

    private heard(message: NetworkRoomChatMessage): void {
        this.chat = [...this.chat, message].slice(-this.chatHistoryLength);
        if (!this.ownIds.has(message.memberId)) this.unreadChat++;
        this.handlers.chatChanged?.();
    }

    private refused(reason: string): void {
        const peer = this.peer;
        this.handlers.refused?.(reason);
        this.disconnected();
        peer?.close();
    }

    private post(message: NetworkRoomClientMessage<Presence, Sent>): void {
        this.peer?.send(encodedRoomMessage(message));
    }
}

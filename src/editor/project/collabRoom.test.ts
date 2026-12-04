import {describe, expect, test} from "../../engine/testing/harness";
import {CHAT_HISTORY_LENGTH, COLLAB_MEMBER_COLORS, COLLAB_PROTOCOL_VERSION, CollabRole, MAX_CHAT_TEXT_LENGTH, MAX_DISPLAY_NAME_LENGTH} from "./collabProtocol";
import type {CollabChatMessage, CollabClientMessage, CollabMember, CollabOperation, CollabServerMessage} from "./collabProtocol";
import {CollabRoom, GUEST_EDITS_REFUSED, MALFORMED_MESSAGE, NOT_JOINED, UNSUPPORTED_VERSION} from "./collabRoom";
import type {CollabJoinOptions, CollabMembership} from "./collabRoom";

const SCENE = "scenes/level.scene.json";
const FIRST_VERSION = "v1";
const SECOND_VERSION = "v2";
const UNKNOWN_VERSION = "v9";
const RENAME: CollabOperation = {kind: "rename", target: 1, name: "Door"};
const FLOOR = 10;
const BLOCK = 32;
const SENT_AT_MS = 1_700_000_000_000;
const GUEST_OPTIONS: CollabJoinOptions = {role: CollabRole.Guest};

class RecordingPeer {
    public readonly received: CollabServerMessage[] = [];
    public closedWith: string | undefined;
    public readonly membership: CollabMembership;

    public constructor(room: CollabRoom, defaultNameOrOptions?: string | CollabJoinOptions) {
        const options = typeof defaultNameOrOptions === "string" ? {defaultName: defaultNameOrOptions} : defaultNameOrOptions ?? {};
        this.membership = room.join({send: message => this.received.push(message), close: reason => this.closedWith = reason}, options);
    }

    public chat(): CollabChatMessage[] {
        return this.received.flatMap(message => message.type === "chat" ? [message.message] : []);
    }

    public send(message: CollabClientMessage | object): void {
        this.membership.receive(JSON.parse(JSON.stringify(message)));
    }

    public join(name: string | null = null): void {
        this.send({type: "join", version: COLLAB_PROTOCOL_VERSION, name});
    }

    public last<T extends CollabServerMessage["type"]>(type: T): Extract<CollabServerMessage, {readonly type: T}> | undefined {
        return [...this.received].reverse().find((message): message is Extract<CollabServerMessage, {readonly type: T}> => message.type === type);
    }

    public members(): readonly CollabMember[] {
        return this.last("members")?.members ?? [];
    }
}

describe("the collaboration room", () => {
    test("members join with unique names and colours and leave again", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room, "ana");
        const twin = new RecordingPeer(room, "ana");
        const guest = new RecordingPeer(room);
        ana.join();
        twin.join();
        guest.join("  ");
        expect(ana.last("welcome")?.memberId).toBe(1);
        expect(guest.members().map(member => member.name)).toEqual(["ana", "ana (2)", "Collaborator 3"]);
        expect(guest.members().map(member => member.color)).toEqual(COLLAB_MEMBER_COLORS.slice(0, 3));
        twin.membership.leave();
        expect(ana.members().map(member => member.name)).toEqual(["ana", "Collaborator 3"]);
        const late = new RecordingPeer(room);
        late.join("Ben");
        expect(late.members().find(member => member.name === "Ben")?.color).toBe(COLLAB_MEMBER_COLORS[1]);
    });

    test("a member renames itself; the new name stays unique, and an empty name falls back to its default", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room, "ana");
        const ben = new RecordingPeer(room);
        ana.join();
        ben.join("Ben");
        ana.send({type: "rename", name: "Ben"});
        expect(ben.members().map(member => member.name)).toEqual(["Ben (2)", "Ben"]);
        ben.send({type: "rename", name: "Ben"});
        ana.send({type: "rename", name: " "});
        expect(ben.members().map(member => member.name)).toEqual(["ana", "Ben"]);
        ana.send({type: "rename", name: "x".repeat(MAX_DISPLAY_NAME_LENGTH * 2)});
        expect(ben.members()[0].name.length).toBe(MAX_DISPLAY_NAME_LENGTH);
    });

    test("presence is broadcast with the member list", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room);
        const ben = new RecordingPeer(room);
        ana.join("Ana");
        ben.join("Ben");
        ana.send({type: "presence", presence: {activeScene: SCENE, selection: [{path: SCENE, recordId: 2}]}});
        expect(ben.members().find(member => member.name === "Ana")?.selection).toEqual([{path: SCENE, recordId: 2}]);
    });

    test("operations are stamped in arrival order and sent to every member, the sender too", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room);
        const ben = new RecordingPeer(room);
        ana.join();
        ben.join();
        ana.send({type: "op", opId: 7, path: SCENE, op: RENAME});
        ben.send({type: "op", opId: 1, path: SCENE, op: {kind: "destroy", target: 1}});
        const seen = (peer: RecordingPeer) => peer.received.flatMap(message => message.type === "op" ? [[message.seq, message.memberId, message.opId]] : []);
        expect(seen(ana)).toEqual([[1, 1, 7], [2, 2, 1]]);
        expect(seen(ben)).toEqual(seen(ana));
        expect(room.loggedOperationCount(SCENE)).toBe(2);
    });

    test("an opened scene replays the operations since its base, and a save drops them", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room);
        ana.join();
        ana.send({type: "opened", path: SCENE, version: FIRST_VERSION});
        expect(ana.last("replay")?.ops).toEqual([]);
        ana.send({type: "op", opId: 1, path: SCENE, op: RENAME});
        ana.send({type: "op", opId: 2, path: SCENE, op: RENAME});
        const ben = new RecordingPeer(room);
        ben.join();
        ben.send({type: "opened", path: SCENE, version: FIRST_VERSION});
        expect(ben.last("replay")?.ops.map(op => op.seq)).toEqual([1, 2]);
        ana.send({type: "saved", path: SCENE, version: SECOND_VERSION, throughSeq: 1});
        expect(ben.last("saved")).toEqual({type: "saved", seq: 3, memberId: 1, path: SCENE, version: SECOND_VERSION, throughSeq: 1});
        expect(room.loggedOperationCount(SCENE)).toBe(1);
        ben.send({type: "opened", path: SCENE, version: FIRST_VERSION});
        expect(ben.last("replayStale")?.path).toBe(SCENE);
        ben.send({type: "opened", path: SCENE, version: SECOND_VERSION});
        expect(ben.last("replay")?.ops.map(op => op.seq)).toEqual([2]);
        ben.send({type: "opened", path: SCENE, version: UNKNOWN_VERSION});
        expect(ben.last("replayUnknown")?.ops.map(op => op.seq)).toEqual([2]);
    });

    test("an unknown version becomes the base when no unsaved edits are logged", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room);
        ana.join();
        ana.send({type: "opened", path: SCENE, version: FIRST_VERSION});
        ana.send({type: "opened", path: SCENE, version: SECOND_VERSION});
        expect(ana.received.filter(message => message.type === "replay").length).toBe(2);
        ana.send({type: "opened", path: SCENE, version: FIRST_VERSION});
        expect(ana.last("replayStale")?.path).toBe(SCENE);
    });

    test("record id blocks never overlap and start above the floor", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room);
        const ben = new RecordingPeer(room);
        ana.join();
        ben.join();
        ana.send({type: "allocate", requestId: 1, path: SCENE, count: BLOCK, floor: FLOOR});
        ben.send({type: "allocate", requestId: 1, path: SCENE, count: BLOCK, floor: FLOOR});
        ana.send({type: "allocate", requestId: 2, path: SCENE, count: 1, floor: 1});
        const blocks = [ana.received, ben.received].flat().flatMap(message => message.type === "allocated" ? [[message.first, message.count]] : []);
        expect(blocks).toEqual([[FLOOR + 1, BLOCK], [FLOOR + 1 + 2 * BLOCK, 1], [FLOOR + 1 + BLOCK, BLOCK]]);
    });

    test("malformed messages, messages before join and other protocol versions are refused", () => {
        const room = new CollabRoom();
        const early = new RecordingPeer(room);
        early.send({type: "presence", presence: {activeScene: null, selection: []}});
        expect(early.closedWith).toBe(NOT_JOINED);
        const old = new RecordingPeer(room);
        old.send({type: "join", version: COLLAB_PROTOCOL_VERSION + 1, name: null});
        expect(old.closedWith).toBe(UNSUPPORTED_VERSION);
        const sloppy = new RecordingPeer(room);
        sloppy.join();
        sloppy.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 0, name: "x"}});
        expect(sloppy.closedWith).toBe(MALFORMED_MESSAGE);
        expect(room.memberCount).toBe(0);
    });

    test("a guest joins as a guest, follows presence and operations, and is refused the moment it sends an edit, a save or an id request", () => {
        for (const refused of [
            {type: "op", opId: 1, path: SCENE, op: RENAME},
            {type: "saved", path: SCENE, version: SECOND_VERSION, throughSeq: 0},
            {type: "allocate", requestId: 1, path: SCENE, count: 1, floor: 0},
        ]) {
            const room = new CollabRoom();
            const ana = new RecordingPeer(room);
            const gus = new RecordingPeer(room, GUEST_OPTIONS);
            ana.join("Ana");
            gus.join();
            expect(ana.members().map(member => [member.name, member.role])).toEqual([["Ana", CollabRole.Editor], ["Guest 2", CollabRole.Guest]]);
            gus.send({type: "presence", presence: {activeScene: SCENE, selection: [{path: SCENE, recordId: 2}]}});
            gus.send({type: "opened", path: SCENE, version: FIRST_VERSION});
            gus.send({type: "rename", name: "Gus"});
            ana.send({type: "op", opId: 1, path: SCENE, op: RENAME});
            expect([gus.last("replay")?.path, gus.last("op")?.opId, ana.members()[1].name, ana.members()[1].selection.length]).toEqual([SCENE, 1, "Gus", 1]);
            gus.send(refused);
            expect([refused.type, gus.closedWith, gus.last("refused")?.reason]).toEqual([refused.type, GUEST_EDITS_REFUSED, GUEST_EDITS_REFUSED]);
            expect([room.loggedOperationCount(SCENE), room.memberCount, ana.members().length]).toEqual([1, 1, 1]);
        }
    });

    test("chat goes to every member, the sender too, with its name, colour and time; text is trimmed, cut to the limit, and empty text is dropped", () => {
        const room = new CollabRoom(() => SENT_AT_MS);
        const ana = new RecordingPeer(room);
        const gus = new RecordingPeer(room, GUEST_OPTIONS);
        ana.join("Ana");
        gus.join("Gus");
        ana.send({type: "chat", text: "  hello  "});
        gus.send({type: "chat", text: "   "});
        gus.send({type: "chat", text: "y".repeat(MAX_CHAT_TEXT_LENGTH * 2)});
        expect(ana.chat()).toEqual(gus.chat());
        expect(ana.chat().map(message => [message.id, message.name, message.color, message.text.length, message.timeMs])).toEqual([
            [1, "Ana", COLLAB_MEMBER_COLORS[0], "hello".length, SENT_AT_MS],
            [2, "Gus", COLLAB_MEMBER_COLORS[1], MAX_CHAT_TEXT_LENGTH, SENT_AT_MS],
        ]);
        expect(ana.chat()[0].text).toBe("hello");
    });

    test("a joiner is welcomed with the last messages, the history keeps a bounded number of them and is dropped when everyone left", () => {
        const room = new CollabRoom(() => SENT_AT_MS);
        const ana = new RecordingPeer(room);
        ana.join("Ana");
        for (let index = 0; index < CHAT_HISTORY_LENGTH + 2; index++) ana.send({type: "chat", text: `message ${index}`});
        const ben = new RecordingPeer(room);
        ben.join("Ben");
        const welcomed = ben.last("welcome")?.chat ?? [];
        expect([welcomed.length, welcomed[0].text, welcomed[welcomed.length - 1].text]).toEqual([CHAT_HISTORY_LENGTH, "message 2", `message ${CHAT_HISTORY_LENGTH + 1}`]);
        ana.membership.leave();
        ben.membership.leave();
        const late = new RecordingPeer(room);
        late.join("Late");
        expect([room.chatHistory.length, late.last("welcome")?.chat]).toEqual([0, []]);
    });

    test("the logs are dropped once everyone left", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room);
        ana.join();
        ana.send({type: "op", opId: 1, path: SCENE, op: RENAME});
        ana.membership.leave();
        expect(room.loggedOperationCount(SCENE)).toBe(0);
    });
});

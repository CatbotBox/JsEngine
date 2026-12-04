import {describe, expect, test} from "../../engine/testing/harness";
import {COLLAB_MEMBER_COLORS, COLLAB_PROTOCOL_VERSION, MAX_DISPLAY_NAME_LENGTH} from "./collabProtocol";
import type {CollabClientMessage, CollabMember, CollabOperation, CollabServerMessage} from "./collabProtocol";
import {CollabRoom, MALFORMED_MESSAGE, NOT_JOINED, UNSUPPORTED_VERSION} from "./collabRoom";
import type {CollabMembership} from "./collabRoom";

const SCENE = "scenes/level.scene.json";
const FIRST_VERSION = "v1";
const SECOND_VERSION = "v2";
const UNKNOWN_VERSION = "v9";
const RENAME: CollabOperation = {kind: "rename", target: 1, name: "Door"};
const FLOOR = 10;
const BLOCK = 32;

class RecordingPeer {
    public readonly received: CollabServerMessage[] = [];
    public closedWith: string | undefined;
    public readonly membership: CollabMembership;

    public constructor(room: CollabRoom, defaultName?: string) {
        this.membership = room.join({send: message => this.received.push(message), close: reason => this.closedWith = reason}, defaultName === undefined ? {} : {defaultName});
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

    test("the logs are dropped once everyone left", () => {
        const room = new CollabRoom();
        const ana = new RecordingPeer(room);
        ana.join();
        ana.send({type: "op", opId: 1, path: SCENE, op: RENAME});
        ana.membership.leave();
        expect(room.loggedOperationCount(SCENE)).toBe(0);
    });
});

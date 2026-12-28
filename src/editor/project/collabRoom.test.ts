import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {NetworkTransportHandlers} from "../../engine/network";
import {isNestedWithin, MAX_JSON_NESTING, MAX_WRAPPED_JSON_NESTING} from "../../engine/network/receivedJson";
import {MALFORMED_ROOM_MESSAGE} from "../../engine/network/room/networkRoom";
import type {SceneJsonValue} from "../../engine/scene";
import {COLLAB_PROTOCOL_VERSION, CollabRole, MAX_CHAT_TEXT_LENGTH, MAX_COLLAB_MESSAGE_BYTES, MAX_DISPLAY_NAME_LENGTH, MAX_SCENE_PATH_LENGTH} from "./collabProtocol";
import type {CollabMember, CollabNews, CollabOperation, CollabRequest} from "./collabProtocol";
import {CollabRoom, EDIT_TOO_LARGE, GUEST_EDITS_REFUSED, LOST_MEMBERS_REJOIN_TIME_MS, REPLAY_PART_BYTES} from "./collabRoom";
import type {CollabRoomOptions} from "./collabRoom";

const SCENE = "scenes/level.scene.json";
const ASSET = "data/tuning.asset.json";
const FIRST_VERSION = "v1";
const SECOND_VERSION = "v2";
const UNKNOWN_VERSION = "v9";
const RENAME: CollabOperation = {kind: "rename", target: 1, name: "Door"};
const FLOOR = 10;
const BLOCK = 32;
const START_MS = 1_700_000_000_000;
const ROOM_VERSION = 1;
const DATA_FRAME_KIND = 0;
const KEY_LENGTH = 32;
const PART_SHARE = 3;
const ENVELOPE_BYTES = 1024;
const FROM_THE_START = 0;
const LEVELS_ABOVE_PRESENCE_FIELDS = 2;
const LEVELS_ABOVE_EDITED_VALUES = 5;

interface Heard {
    readonly type: string;
    readonly body?: CollabNews;
    readonly [field: string]: unknown;
}

const rooms: CollabRoom[] = [];
let nextKey = 0;

afterEach(() => {
    for (const room of rooms.splice(0)) room.close();
});

function collabRoom(options: CollabRoomOptions = {}): CollabRoom {
    const room = new CollabRoom(options);
    rooms.push(room);
    return room;
}

function largeRename(bytes: number): CollabOperation {
    return {kind: "rename", target: 1, name: "x".repeat(bytes)};
}

function nestedLists(levels: number): SceneJsonValue {
    return JSON.parse("[".repeat(levels) + "]".repeat(levels)) as SceneJsonValue;
}

function presenceWith(extra: unknown): object {
    return {type: "presence", presence: {activeScene: SCENE, selection: [], unsavedFiles: [], extra}};
}

function sizeEdit(value: SceneJsonValue): CollabOperation {
    return {kind: "setFields", edits: [{target: 1, typeName: "Door", key: "size", value}]};
}

class Peer {
    public readonly received: Heard[] = [];
    public closed = false;
    private readonly handlers: NetworkTransportHandlers;

    public constructor(room: CollabRoom, name: string | null, role: CollabRole = CollabRole.Editor) {
        this.handlers = room.acceptor({role})({
            send: frame => {
                if (frame[0] === DATA_FRAME_KIND) this.received.push(JSON.parse(new TextDecoder().decode(frame.subarray(1))) as Heard);
            },
            close: () => this.closed = true,
        });
        this.handlers.opened();
        this.send({type: "join", roomVersion: ROOM_VERSION, version: COLLAB_PROTOCOL_VERSION, name, key: `${nextKey++}`.padStart(KEY_LENGTH, "k")});
    }

    public send(message: object): void {
        const payload = new TextEncoder().encode(JSON.stringify(message));
        const frame = new Uint8Array(1 + payload.length);
        frame[0] = DATA_FRAME_KIND;
        frame.set(payload, 1);
        this.handlers.received(frame);
    }

    public ask(body: CollabRequest | object): void {
        this.send({type: "application", body});
    }

    public open(version: string, afterSeq: number = FROM_THE_START): Extract<CollabNews, {readonly type: "replay" | "replayStale"}> {
        this.ask({type: "opened", path: SCENE, version, afterSeq});
        const [answer] = this.news("replay", "replayStale").slice(-1);
        return answer;
    }

    public edit(opId: number, op: CollabOperation = RENAME): void {
        this.ask({type: "op", opId, path: SCENE, op});
    }

    public news<T extends CollabNews["type"]>(...types: readonly T[]): Extract<CollabNews, {readonly type: T}>[] {
        return this.received.flatMap(({body}) => body !== undefined && (types as readonly string[]).includes(body.type) ? [body as Extract<CollabNews, {readonly type: T}>] : []);
    }

    public members(): readonly CollabMember[] {
        return ([...this.received].reverse().find(message => message.type === "members")?.members ?? []) as readonly CollabMember[];
    }

    public refusal(): unknown {
        return this.closed ? this.received.find(message => message.type === "refused")?.reason : undefined;
    }

    public leave(): void {
        this.handlers.closed(NetworkCloseReason.ClosedByPeer, "");
    }

    public lose(): void {
        this.handlers.closed(NetworkCloseReason.TransportError, "");
    }
}

function answered(answer: Extract<CollabNews, {readonly type: "replay" | "replayStale"}>): unknown {
    return answer.type === "replay" ? [answer.known, answer.ops.map(op => op.seq), answer.complete] : answer.type;
}

describe("the collaboration room", () => {
    test("members have a role and the sharing's own limits on names and chat", () => {
        const room = collabRoom();
        const ana = new Peer(room, null), gus = new Peer(room, null, CollabRole.Guest);
        expect(ana.members().map(member => [member.name, member.role])).toEqual([["Collaborator 1", "editor"], ["Guest 2", "guest"]]);
        gus.send({type: "rename", name: "x".repeat(MAX_DISPLAY_NAME_LENGTH * 2)});
        gus.send({type: "chat", text: "y".repeat(MAX_CHAT_TEXT_LENGTH * 2)});
        gus.send({type: "presence", presence: {activeScene: SCENE, selection: [{path: SCENE, recordId: 2}], unsavedFiles: []}});
        const [, seen] = ana.members();
        expect([seen.name.length, room.chatHistory[0].text.length, seen.presence.selection]).toEqual([MAX_DISPLAY_NAME_LENGTH, MAX_CHAT_TEXT_LENGTH, [{path: SCENE, recordId: 2}]]);
    });

    test("operations are stamped in arrival order and sent to every member, the sender too", () => {
        const room = collabRoom();
        const ana = new Peer(room, "Ana"), ben = new Peer(room, "Ben");
        ana.edit(7);
        ben.edit(1, {kind: "destroy", target: 1});
        const seen = (peer: Peer) => peer.news("op").map(op => [op.seq, op.memberId, op.opId]);
        expect(seen(ana)).toEqual([[1, 1, 7], [2, 2, 1]]);
        expect(seen(ben)).toEqual(seen(ana));
        expect(room.loggedOperationCount(SCENE)).toBe(2);
    });

    test("an opened scene replays the operations since its base, and a save drops them", () => {
        const room = collabRoom();
        const ana = new Peer(room, "Ana");
        expect(answered(ana.open(FIRST_VERSION))).toEqual([true, [], true]);
        ana.edit(1);
        ana.edit(2);
        const ben = new Peer(room, "Ben");
        expect(answered(ben.open(FIRST_VERSION))).toEqual([true, [1, 2], true]);
        ana.ask({type: "saved", path: SCENE, version: SECOND_VERSION, throughSeq: 1});
        expect(ben.news("saved")).toEqual([{type: "saved", seq: 3, memberId: 1, path: SCENE, version: SECOND_VERSION, throughSeq: 1}]);
        expect(room.loggedOperationCount(SCENE)).toBe(1);
        expect(answered(ben.open(FIRST_VERSION))).toBe("replayStale");
        expect(answered(ben.open(SECOND_VERSION))).toEqual([true, [2], true]);
        expect(answered(ben.open(UNKNOWN_VERSION))).toEqual([false, [2], true]);
    });

    test("a long replay comes in parts that go on where the last one ended, and starts again after a save", () => {
        const room = collabRoom();
        const ana = new Peer(room, "Ana"), ben = new Peer(room, "Ben");
        ana.open(FIRST_VERSION);
        for (let opId = 1; opId <= PART_SHARE + 1; opId++) ana.edit(opId, largeRename(REPLAY_PART_BYTES / PART_SHARE - ENVELOPE_BYTES));
        expect(answered(ben.open(FIRST_VERSION))).toEqual([true, [1, 2, 3], false]);
        ana.edit(9);
        expect(answered(ben.open(FIRST_VERSION, 3))).toEqual([true, [4, 5], true]);
        ana.ask({type: "saved", path: SCENE, version: FIRST_VERSION, throughSeq: 4});
        const again = ben.open(FIRST_VERSION, 3);
        expect([answered(again), again.type === "replay" ? again.afterSeq : undefined]).toEqual([[true, [5], true], FROM_THE_START]);
    });

    test("an unknown version becomes the base when no unsaved edits are logged", () => {
        const ana = new Peer(collabRoom(), "Ana");
        ana.open(FIRST_VERSION);
        expect(answered(ana.open(SECOND_VERSION))).toEqual([true, [], true]);
        expect(answered(ana.open(FIRST_VERSION))).toBe("replayStale");
    });

    test("a file put back to an earlier version is the base again, unless unsaved edits are logged; those then reach whoever opens it", async () => {
        const room = collabRoom(), ana = new Peer(room, "Ana"), onDisk = (version: string | null) => room.changedOnDisk([SCENE, ASSET], async () => version);
        ana.open(FIRST_VERSION);
        ana.open(SECOND_VERSION);
        expect(answered(ana.open(FIRST_VERSION))).toBe("replayStale");
        await onDisk(null);
        expect(answered(ana.open(FIRST_VERSION))).toBe("replayStale");
        await onDisk(FIRST_VERSION);
        expect([answered(ana.open(FIRST_VERSION)), answered(ana.open(SECOND_VERSION))]).toEqual([[true, [], true], "replayStale"]);
        ana.edit(1);
        await onDisk(SECOND_VERSION);
        expect([answered(ana.open(SECOND_VERSION)), answered(ana.open(FIRST_VERSION))]).toEqual([[false, [1], true], [true, [1], true]]);
    });

    test("what a guest opens changes nothing for the editors", () => {
        const room = collabRoom();
        const gus = new Peer(room, "Gus", CollabRole.Guest), ana = new Peer(room, "Ana");
        expect(answered(gus.open(UNKNOWN_VERSION))).toEqual([true, [], true]);
        ana.edit(1);
        expect(answered(gus.open(UNKNOWN_VERSION))).toEqual([true, [1], true]);
        expect(answered(ana.open(FIRST_VERSION))).toEqual([true, [1], true]);
        ana.ask({type: "saved", path: SCENE, version: SECOND_VERSION, throughSeq: 1});
        expect(answered(gus.open(UNKNOWN_VERSION))).toEqual([true, [], true]);
        expect(answered(ana.open(SECOND_VERSION))).toEqual([true, [], true]);
    });

    test("record id blocks never overlap and start above the floor", () => {
        const room = collabRoom();
        const ana = new Peer(room, "Ana"), ben = new Peer(room, "Ben");
        const allocate = (peer: Peer, requestId: number, count: number, floor: number) => {
            peer.ask({type: "allocate", requestId, path: SCENE, count, floor});
            const [allocated] = peer.news("allocated").slice(-1);
            return [allocated.requestId, allocated.first, allocated.count];
        };
        expect(allocate(ana, 1, BLOCK, FLOOR)).toEqual([1, FLOOR + 1, BLOCK]);
        expect(allocate(ben, 1, BLOCK, FLOOR)).toEqual([1, FLOOR + 1 + BLOCK, BLOCK]);
        expect(allocate(ana, 2, 1, 1)).toEqual([2, FLOOR + 1 + 2 * BLOCK, 1]);
    });

    test("a guest follows, and is refused the moment it sends an edit, a save or an id request, whatever role it claims", () => {
        for (const refused of [
            {type: "op", opId: 1, path: SCENE, op: RENAME},
            {type: "op", opId: 1, path: SCENE, op: RENAME, role: "editor"},
            {type: "saved", path: SCENE, version: SECOND_VERSION, throughSeq: 0},
            {type: "allocate", requestId: 1, path: SCENE, count: 1, floor: 0},
        ]) {
            const room = collabRoom();
            const ana = new Peer(room, "Ana"), gus = new Peer(room, "Gus", CollabRole.Guest);
            gus.send({type: "join", roomVersion: ROOM_VERSION, version: COLLAB_PROTOCOL_VERSION, name: "Gus", key: "g".repeat(KEY_LENGTH), role: "editor"});
            gus.open(FIRST_VERSION);
            ana.edit(1);
            expect([gus.news("op").length, ana.members()[1].role]).toEqual([1, CollabRole.Guest]);
            gus.ask(refused);
            expect([refused.type, gus.refusal()]).toEqual([refused.type, GUEST_EDITS_REFUSED]);
            expect([room.loggedOperationCount(SCENE), room.memberCount, ana.members().length]).toEqual([1, 1, 1]);
        }
    });

    test("malformed requests and an edit too large to replay end their author's session and are not logged", () => {
        const room = collabRoom();
        const ana = new Peer(room, "Ana");
        for (const refused of [
            {type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 0, name: "x"}},
            {type: "op", opId: 1, path: "s".repeat(MAX_SCENE_PATH_LENGTH + 1), op: RENAME},
            {type: "opened", path: SCENE, version: FIRST_VERSION},
            {type: "op", opId: 1, path: SCENE, op: largeRename(MAX_COLLAB_MESSAGE_BYTES - ENVELOPE_BYTES)},
        ]) {
            const sloppy = new Peer(room, "Sloppy");
            sloppy.ask(refused);
            expect([sloppy.closed, room.memberCount, room.loggedOperationCount(refused.path)]).toEqual([true, 1, 0]);
            if (refused.type === "op" && refused.op !== undefined && JSON.stringify(refused).length > REPLAY_PART_BYTES) expect(`${sloppy.refusal()}`.startsWith(EDIT_TOO_LARGE)).toBe(true);
        }
        expect([ana.closed, ana.news("op")]).toEqual([false, []]);
    });

    test("what nests too deep ends its author's session and reaches nobody; the deepest allowed reaches everyone, replayed too", () => {
        const deepDocument = JSON.stringify(nestedLists(MAX_WRAPPED_JSON_NESTING + 1));
        const operations: readonly CollabOperation[] = [
            sizeEdit(nestedLists(MAX_JSON_NESTING)),
            {kind: "instantiate", documentText: deepDocument, recordIds: [], parent: null, after: null, prefabSourcePath: null},
            {kind: "updatePrefab", sourcePath: SCENE, documentText: deepDocument, recordIds: []},
            {kind: "revertPrefab", target: 1, paths: null, documentText: deepDocument, recordIds: []},
        ];
        const messages = [presenceWith(nestedLists(MAX_JSON_NESTING)), ...operations.map(op => ({type: "application", body: {type: "op", opId: 1, path: SCENE, op}}))];
        for (const message of messages) {
            const room = collabRoom();
            const ana = new Peer(room, "Ana"), mallory = new Peer(room, "Mallory");
            mallory.send(message);
            expect([mallory.refusal(), ana.closed, room.loggedOperationCount(SCENE)]).toEqual([MALFORMED_ROOM_MESSAGE, false, 0]);
        }
        const room = collabRoom();
        const ana = new Peer(room, "Ana"), ben = new Peer(room, "Ben");
        ana.send(presenceWith(nestedLists(MAX_JSON_NESTING - LEVELS_ABOVE_PRESENCE_FIELDS)));
        ana.edit(1, sizeEdit(nestedLists(MAX_JSON_NESTING - LEVELS_ABOVE_EDITED_VALUES)));
        expect([answered(ben.open(FIRST_VERSION)), ben.news("op").length, ben.members()[0].presence.activeScene]).toEqual([[true, [1], true], 1, SCENE]);
        expect(ben.received.every(message => isNestedWithin(JSON.stringify(message), MAX_WRAPPED_JSON_NESTING))).toBe(true);
    });

    test("unsaved edits in a file are those since its last save, with who made them unless they left, and those members say they have elsewhere", () => {
        const room = collabRoom(), ana = new Peer(room, "Ana"), ben = new Peer(room, "Ben");
        const [anaEditor, benEditor] = ana.members().map(({id, name}) => ({id, name}));
        const unsaved = () => room.unsavedEditsIn([SCENE, ASSET]);
        ana.open(FIRST_VERSION);
        ana.edit(1);
        ana.edit(2);
        ben.edit(1);
        ben.send({type: "presence", presence: {activeScene: SCENE, selection: [], unsavedFiles: [ASSET, "data/free.asset.json"]}});
        expect(unsaved()).toEqual([{path: SCENE, editorOrNone: anaEditor}, {path: SCENE, editorOrNone: benEditor}, {path: ASSET, editorOrNone: benEditor}]);
        ben.leave();
        expect(unsaved()).toEqual([{path: SCENE, editorOrNone: anaEditor}, {path: SCENE}]);
        ana.ask({type: "saved", path: SCENE, version: SECOND_VERSION, throughSeq: 3});
        expect(unsaved()).toEqual([]);
    });

    test("a member that does not say which files it has unsaved is refused", () => {
        const refused = [undefined, "data/a.asset.json", [1]].map(unsavedFiles => {
            const peer = new Peer(collabRoom(), "Ana");
            peer.send({type: "presence", presence: {activeScene: null, selection: [], unsavedFiles}});
            return peer.closed;
        });
        expect(refused).toEqual([true, true, true]);
    });

    test("unsaved edits are dropped once everyone left, but wait a while for members that lost their connection", () => {
        let nowMs = START_MS;
        const room = collabRoom({nowMs: () => nowMs});
        const editAlone = (): Peer => {
            const ana = new Peer(room, "Ana");
            ana.edit(1);
            return ana;
        };
        editAlone().leave();
        expect(room.loggedOperationCount(SCENE)).toBe(0);
        editAlone().lose();
        nowMs += LOST_MEMBERS_REJOIN_TIME_MS - 1;
        const back = new Peer(room, "Ana");
        expect(room.loggedOperationCount(SCENE)).toBe(1);
        back.lose();
        nowMs += LOST_MEMBERS_REJOIN_TIME_MS;
        new Peer(room, "Ben");
        expect(room.loggedOperationCount(SCENE)).toBe(0);
    });
});

import {describe, expect, test} from "../../engine/testing/harness";
import {rejectionOf} from "../../engine/testing/promises";
import type {Entity} from "../../engine/core";
import {EditorClient} from "./editorClient";
import {EMPTY_LOAD_REPORT, FakeProjectWorker} from "./fakeProjectWorker";
import {reloadIntoSession, reloadNotices} from "./hotReload";
import {entityRemapOf} from "./snapshotEntityPairing";

const OLD_URL = "old.js";
const NEW_URL = "new.js";
const ENTITY_COUNT = 3;
const SHORT_START_TIMEOUT_MS = 5;
const LATE_START_MS = 30;
const NO_TIME_MS = 0;
const CHANGE_INTERVAL_MS = 1;
const SHORT_UNCHANGED_TIMEOUT_MS = 150;

function entities(...handles: number[]): Entity[] {
    return handles as unknown as Entity[];
}

class FakeSession {
    public disposed = false;
    public readonly client: EditorClient;

    public constructor(public readonly worker: FakeProjectWorker) {
        this.client = new EditorClient(worker);
    }

    public dispose(): void {
        this.disposed = true;
        this.client.close();
    }
}

describe("hot reload helpers", () => {
    test("without records the entity remap pairs exported and imported entities by position", () => {
        const remap = entityRemapOf({entities: entities(10, 11, 12)}, {entities: entities(20, 21)});
        expect([...remap]).toEqual([[10, 20], [11, 21]]);
    });

    test("the entity remap pairs entities by scene and record id, and pairs the rest by position among themselves", () => {
        const before = {
            entities: entities(10, 11, 12, 13),
            records: [{sceneId: 1, recordId: 4}, null, {sceneId: 2, recordId: 4}, {sceneId: 1, recordId: 9}],
        };
        const after = {
            entities: entities(20, 21, 22, 23),
            records: [{sceneId: 2, recordId: 4}, {sceneId: 1, recordId: 4}, {sceneId: 1, recordId: 7}, null],
        };
        expect([...entityRemapOf(before, after)]).toEqual([[10, 21], [12, 20], [11, 22], [13, 23]]);
    });

    test("report notices name changed schemas and everything that was dropped", () => {
        const notices = reloadNotices({
            ...EMPTY_LOAD_REPORT,
            changedSchemas: [{typeName: "Enemy", addedKeys: ["armor"], removedKeys: ["speed"]}],
            skippedComponentTypes: [{typeName: "Loose", entityCount: 3}],
            skippedResourceTypes: ["Score"],
        }, 7);
        expect(notices).toEqual([
            {level: "info", text: "Reloaded the game code (7 entities carried over)"},
            {level: "warn", text: "Enemy changed: new fields armor start at their defaults; removed fields speed were dropped"},
            {level: "warn", text: "Loose was dropped from 3 entities: it has no registered schema in the new code"},
            {level: "warn", text: "Resource Score was reset: it has no registered schema in the new code"},
        ]);
        expect(reloadNotices(EMPTY_LOAD_REPORT, 0).length).toBe(1);
    });
});

describe("reloadIntoSession", () => {
    test("sends the exported record ids with the import and pairs entities by record when the new world lists them in another order", async () => {
        const previous = new FakeProjectWorker(OLD_URL, ENTITY_COUNT);
        const next = new FakeSession(new FakeProjectWorker(NEW_URL, ENTITY_COUNT));
        next.worker.importsInReverse = true;
        const reloaded = await reloadIntoSession(new EditorClient(previous), async () => next);
        const importRequest = next.worker.posted.map(message => (message as {request?: {op?: string, recordIds?: unknown}}).request).find(request => request?.op === "importSnapshot");
        expect(importRequest?.recordIds).toEqual([1, 2, 3]);
        expect(reloaded.imported.entities).toEqual(entities(6, 5, 4));
        expect([...reloaded.remap]).toEqual([[1, 4], [2, 5], [3, 6]]);
    });

    test("what changes before the new world is ready, or while the scene is carried over, is carried over too", async () => {
        const previous = new FakeProjectWorker(OLD_URL, ENTITY_COUNT), client = new EditorClient(previous);
        const next = new FakeSession(new FakeProjectWorker(NEW_URL, ENTITY_COUNT));
        const change = () => client.request({op: "renameEntity", entity: entities(1)[0], name: "Changed"});
        const reloaded = await reloadIntoSession(client, async () => {
            await change();
            return next;
        }, {prepare: async () => void await change()});
        expect(previous.requestedOps).toEqual(["renameEntity", "exportSnapshot", "renameEntity", "exportSnapshot"]);
        expect(next.worker.requestedOps).toEqual(["importSnapshot", "importSnapshot"]);
        expect(reloaded.session).toBe(next);
    });

    test("requests that only read do not repeat the carrying over", async () => {
        const previous = new FakeProjectWorker(OLD_URL, ENTITY_COUNT), client = new EditorClient(previous);
        const next = new FakeSession(new FakeProjectWorker(NEW_URL, ENTITY_COUNT));
        await reloadIntoSession(client, async () => next, {prepare: async () => void await client.request({op: "listEntities"})});
        expect(next.worker.requestedOps).toEqual(["importSnapshot"]);
    });

    test("a scene that never stops changing keeps the old world and says why", async () => {
        const previous = new FakeProjectWorker(OLD_URL, ENTITY_COUNT), client = new EditorClient(previous);
        const next = new FakeSession(new FakeProjectWorker(NEW_URL, ENTITY_COUNT));
        const error = await rejectionOf(reloadIntoSession(client, async () => next, {prepare: async () => void client.request({op: "step"}), unchangedTimeoutMs: NO_TIME_MS}));
        expect(error.message).toBe(`the scene kept changing for ${NO_TIME_MS} ms`);
        expect([next.disposed, previous.terminated]).toEqual([true, false]);
    });

    test("changes that never pause do not hold the reload past its limit", async () => {
        const previous = new FakeProjectWorker(OLD_URL, ENTITY_COUNT), client = new EditorClient(previous);
        const next = new FakeSession(new FakeProjectWorker(NEW_URL, ENTITY_COUNT));
        const changing = setInterval(() => void client.request({op: "step"}), CHANGE_INTERVAL_MS);
        const error = await rejectionOf(reloadIntoSession(client, async () => next, {prepare: async () => void client.request({op: "step"}), unchangedTimeoutMs: SHORT_UNCHANGED_TIMEOUT_MS}));
        clearInterval(changing);
        expect(error.message).toBe(`the scene kept changing for ${SHORT_UNCHANGED_TIMEOUT_MS} ms`);
    });

    test("a failed import disposes the next session and rejects, leaving the old world alone", async () => {
        const previous = new FakeProjectWorker(OLD_URL, ENTITY_COUNT);
        const next = new FakeSession(new FakeProjectWorker(NEW_URL, ENTITY_COUNT));
        next.worker.failingOps.add("importSnapshot");
        const error = await rejectionOf(reloadIntoSession(new EditorClient(previous), async () => next));
        expect(error.message.includes("importSnapshot failed")).toBe(true);
        expect(next.disposed).toBe(true);
        expect(previous.terminated).toBe(false);
    });

    test("a session that starts after the timeout is disposed when it arrives", async () => {
        const previous = new FakeProjectWorker(OLD_URL, ENTITY_COUNT);
        const late = new FakeSession(new FakeProjectWorker(NEW_URL, ENTITY_COUNT));
        const starting = new Promise<FakeSession>(resolve => setTimeout(() => resolve(late), LATE_START_MS));
        const error = await rejectionOf(reloadIntoSession(new EditorClient(previous), () => starting, {startTimeoutMs: SHORT_START_TIMEOUT_MS}));
        expect(error.message).toBe(`The rebuilt game did not finish within ${SHORT_START_TIMEOUT_MS} ms`);
        await starting;
        expect(late.disposed).toBe(true);
        expect(late.worker.requestedOps).toEqual([]);
    });
});

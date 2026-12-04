import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import {FAKE_PROJECT_NAME, FakeProjectServer, fakeWorkerUrl, rebuiltEvent} from "./fakeProjectServer";
import {FakeProjectWorker} from "./fakeProjectWorker";
import type {ProjectWorldChange} from "./projectPlayWorld";
import {ProjectWorldSession} from "./projectWorldSession";

const ENTITY_COUNT = 4;
const WAIT_LIMIT_MS = 2000;
const POLL_MS = 1;
const BUILD_ERROR = "scripts/historyPanel.ts:88:24: Unexpected ;";
const STARTUP_ERROR = "the new build threw while starting";
const DID_NOT_BUILD_LINE = `error: The game code did not build:\n${BUILD_ERROR}`;
const KEPT_RUNNING_LINE = `error: Hot reload failed, the previous game code keeps running: ${STARTUP_ERROR}`;
const LOADED_LINE = `info: Loaded ${FAKE_PROJECT_NAME}: ${ENTITY_COUNT} entities`;
const RELOADED_LINE = `info: Reloaded the game code (${ENTITY_COUNT} entities carried over)`;

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = Date.now() + WAIT_LIMIT_MS;
    while (!condition()) {
        if (Date.now() > deadline) return false;
        await new Promise(done => setTimeout(done, POLL_MS));
    }
    return true;
}

function openedSession() {
    const server = new FakeProjectServer();
    const lines: string[] = [];
    const spawned: FakeProjectWorker[] = [];
    const changes: ProjectWorldChange[] = [];
    const session = new ProjectWorldSession({
        projectPath: "src/editor/app",
        backend: "pixels",
        createCanvas: () => ({}) as OffscreenCanvas,
        fetch: server.fetch,
        spawnWorker: url => {
            const worker = new FakeProjectWorker(url, ENTITY_COUNT);
            spawned.push(worker);
            return worker;
        },
        report: (level, text) => lines.push(`${level}: ${text}`),
        onWorldChanged: change => changes.push(change),
    });
    return {server, lines, spawned, changes, session, opening: session.open()};
}

describe("last-known-good project world (a rebuild that fails never replaces the world that runs)", () => {
    test("a build that fails and then one that cannot start both leave the first world running and answering, each error reported; the next good build reloads from it", async () => {
        const {server, lines, spawned, changes, session} = openedSession();
        expect(await waitUntil(() => spawned.length === 1)).toBe(true);
        spawned[0].ready();
        expect(await waitUntil(() => lines.includes(LOADED_LINE) && server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_BUILD_FAILED, {errors: [BUILD_ERROR]});
        expect(await waitUntil(() => lines.includes(DID_NOT_BUILD_LINE))).toBe(true);
        expect([spawned.length, session.running, (await session.request({op: "listEntities"})).entities.length]).toEqual([1, true, ENTITY_COUNT]);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(2)));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        spawned[1].send({type: "error", message: STARTUP_ERROR});
        expect(await waitUntil(() => lines.includes(KEPT_RUNNING_LINE))).toBe(true);
        expect([spawned[0].terminated, spawned[1].terminated, changes]).toEqual([false, true, ["started"]]);
        await session.request({op: "step"});
        expect(spawned[0].requestedOps.at(-1)).toBe("step");
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(3)));
        expect(await waitUntil(() => spawned.length === 3)).toBe(true);
        spawned[2].ready();
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect([spawned.map(worker => worker.terminated), spawned[2].url, changes]).toEqual([[true, true, false], fakeWorkerUrl(3), ["started", "reloaded"]]);
        session.dispose();
    });

    test("once the world has stopped, a failed build starts nothing and the next good build starts a fresh world", async () => {
        const {server, lines, spawned, changes, session} = openedSession();
        expect(await waitUntil(() => spawned.length === 1)).toBe(true);
        spawned[0].ready();
        expect(await waitUntil(() => lines.includes(LOADED_LINE) && server.openStreams > 0)).toBe(true);
        spawned[0].fail("uncaught at module level");
        server.send(PROJECT_EVENT_BUILD_FAILED, {errors: [BUILD_ERROR]});
        expect(await waitUntil(() => lines.includes(DID_NOT_BUILD_LINE))).toBe(true);
        expect([session.running, spawned.length, changes]).toEqual([false, 1, ["started", "stopped"]]);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(2)));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        spawned[1].ready();
        expect(await waitUntil(() => session.running && changes.length === 3)).toBe(true);
        expect([spawned[1].requestedOps, changes]).toEqual([["listEntities"], ["started", "stopped", "started"]]);
        session.dispose();
    });
});

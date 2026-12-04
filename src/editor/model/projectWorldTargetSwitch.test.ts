import {describe, expect, test} from "../../engine/testing/harness";
import type {GameTarget} from "../project/editorSettings";
import {PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import {FAKE_PROJECT_NAME, FAKE_PROJECT_WORLD_TARGET, FakeProjectServer, fakeWorkerUrl, rebuiltEvent} from "./fakeProjectServer";
import {FakeProjectWorker} from "./fakeProjectWorker";
import type {ProjectWorldChange} from "./projectPlayWorld";
import {ProjectWorldSession} from "./projectWorldSession";
import {projectWorldTargetChoice, projectWorldTargetProblem} from "./projectWorldTargets";

const ENTITY_COUNT = 3;
const WAIT_LIMIT_MS = 2000;
const POLL_MS = 1;
const PROJECT_WORLD_BACKEND = "pixels";
const WINDOW_PIXELS: GameTarget = {target: "window", backend: "pixels"};
const WEB_GPU: GameTarget = {target: "web", backend: "gpu"};
const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const SECOND_WORKER_URL = fakeWorkerUrl(2);
const THIRD_WORKER_URL = fakeWorkerUrl(3);
const FAKE_CANVAS = {} as OffscreenCanvas;
const RELOADED_LINE = `info: Reloaded the game code (${ENTITY_COUNT} entities carried over)`;

interface Opened {
    readonly session: ProjectWorldSession;
    readonly lines: string[];
    readonly spawned: FakeProjectWorker[];
    readonly changes: ProjectWorldChange[];
}

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = Date.now() + WAIT_LIMIT_MS;
    while (!condition()) {
        if (Date.now() > deadline) return false;
        await new Promise(done => setTimeout(done, POLL_MS));
    }
    return true;
}

async function opened(server: FakeProjectServer): Promise<Opened> {
    const lines: string[] = [], spawned: FakeProjectWorker[] = [], changes: ProjectWorldChange[] = [];
    const session = new ProjectWorldSession({
        projectPath: "demo/2d",
        backend: PROJECT_WORLD_BACKEND,
        createCanvas: () => FAKE_CANVAS,
        fetch: server.fetch,
        spawnWorker: url => {
            const worker = new FakeProjectWorker(url, ENTITY_COUNT);
            spawned.push(worker);
            setTimeout(() => worker.ready(), 0);
            return worker;
        },
        report: (level, text) => lines.push(`${level}: ${text}`),
        onWorldChanged: change => changes.push(change),
    });
    expect(await session.open()).toBe(true);
    expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
    return {session, lines, spawned, changes};
}

describe("the project world's target", () => {
    test("only targets on the host's own backend run in the editor app, and the reason names both backends", () => {
        expect(projectWorldTargetProblem("pixels", WINDOW_PIXELS)).toBeUndefined();
        expect(projectWorldTargetProblem("cells", WEB_GPU)).toBe("The editor app runs on Cells here, and its Game view shows only Cells targets; WebGPU needs the editor app on WebGPU");
        const choose = projectWorldTargetChoice("cells");
        expect([choose(TERMINAL), choose(WEB_GPU), choose(undefined)]).toEqual([TERMINAL, {target: "web", backend: "cells"}, {target: "web", backend: "cells"}]);
    });

    test("opening builds the target remembered in the project's editor settings when the host can run it", async () => {
        const server = new FakeProjectServer();
        server.editorSettings = {gameTarget: WINDOW_PIXELS};
        server.buildResult = {workerUrl: fakeWorkerUrl(1), gameTarget: WINDOW_PIXELS, warnings: []};
        const {session} = await opened(server);
        expect([server.builtTargets, session.gameTarget]).toEqual([[WINDOW_PIXELS], WINDOW_PIXELS]);
        session.dispose();
    });

    test("switching remembers the target, rebuilds for it and hot-reloads the world onto it; rebuilds for the old target are then ignored", async () => {
        const server = new FakeProjectServer();
        const {session, lines, spawned, changes} = await opened(server);
        expect(session.gameTarget).toEqual(FAKE_PROJECT_WORLD_TARGET);
        server.buildResult = {workerUrl: SECOND_WORKER_URL, gameTarget: WINDOW_PIXELS, warnings: []};
        await session.switchTarget(WINDOW_PIXELS);
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect([server.editorSettings.gameTarget, server.builtTargets.at(-1), session.gameTarget]).toEqual([WINDOW_PIXELS, WINDOW_PIXELS, WINDOW_PIXELS]);
        expect([spawned.map(worker => worker.url).at(-1), spawned[0].terminated, changes]).toEqual([SECOND_WORKER_URL, true, ["started", "reloaded"]]);
        expect(lines.includes("info: Switched to Target: Window (Pixels)")).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(THIRD_WORKER_URL, FAKE_PROJECT_WORLD_TARGET));
        await new Promise(done => setTimeout(done, POLL_MS));
        expect(spawned.length).toBe(2);
        session.dispose();
    });

    test("a target the host cannot show is refused, and a failed build keeps the world on its current target", async () => {
        const server = new FakeProjectServer();
        const {session, lines, spawned} = await opened(server);
        await session.switchTarget(TERMINAL);
        expect([lines.at(-1)?.startsWith("error: The editor app runs on Pixels here"), server.builtTargets.length]).toEqual([true, 1]);
        server.buildResult = {errors: ["game.ts(1,1): error"]};
        await session.switchTarget(WINDOW_PIXELS);
        expect([lines.at(-1), spawned.length, session.gameTarget]).toEqual([`error: The game code did not build for Target: Window (Pixels):\ngame.ts(1,1): error`, 1, FAKE_PROJECT_WORLD_TARGET]);
        expect(lines.some(line => line.includes(FAKE_PROJECT_NAME) && line.startsWith("error"))).toBe(false);
        session.dispose();
    });
});

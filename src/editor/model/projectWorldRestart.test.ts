import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {nextTask, waitUntil} from "../../engine/testing/promises";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorMode} from "../editorProtocol";
import {PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import {FAKE_PROJECT_NAME, FakeProjectServer, fakeWorkerUrl, rebuiltEvent} from "./fakeProjectServer";
import {FakeProjectWorker} from "./fakeProjectWorker";
import type {ProjectWorldChange} from "./projectPlayWorld";
import {ProjectWorldSession} from "./projectWorldSession";
import {runningSystemMemory, RunningSystemWriter} from "./runningSystem";
import {troubleIsNoticed} from "./worldTrouble";
import {HANG_LIMITS, PULSE_INTERVAL_MS} from "./worldHangWatch";
import {REPEATED_FAILURE_MS} from "./worldRestarts";

const ENTITY_COUNT = 2;
const FAILURE = "no more memory";
const STOPPED_LINE = `error: ${FAKE_PROJECT_NAME} stopped: ${FAILURE}`;
const RUNNING_SYSTEM = "LoopingSystem";
const HUNG_LINE = `error: ${FAKE_PROJECT_NAME} stopped: the game code did not answer for 10 s; ${RUNNING_SYSTEM} was running`;
const STAYS_STOPPED = "stopped again right after it was started";
const REQUEST_TIMEOUT_MS = 50;
const FAKE_CANVAS = {} as OffscreenCanvas;

describe("a project world that stops is started again", () => {
    let server: FakeProjectServer;
    let session: ProjectWorldSession;
    let spawned: FakeProjectWorker[];
    let changes: ProjectWorldChange[];
    let lines: string[];
    let nowMs: number;
    let ticks: Set<() => void>;
    let starts: (worker: FakeProjectWorker) => void;
    let broughtBack: () => Promise<void>;
    let wakes: number;
    let shown: boolean;

    beforeEach(async () => {
        server = new FakeProjectServer();
        spawned = [];
        changes = [];
        lines = [];
        nowMs = 0;
        wakes = 0;
        shown = true;
        ticks = new Set();
        starts = worker => worker.ready();
        broughtBack = () => Promise.resolve();
        session = new ProjectWorldSession({
            projectPath: "demo/2d",
            backend: "pixels",
            createCanvas: () => FAKE_CANVAS,
            fetch: server.fetch,
            spawnWorker: url => {
                const worker = new FakeProjectWorker(url, ENTITY_COUNT);
                spawned.push(worker);
                setTimeout(() => starts(worker), 0);
                return worker;
            },
            report: (level, text) => lines.push(`${level}: ${text}`),
            onWorldChanged: change => {
                changes.push(change);
                return change === "stopped" ? undefined : broughtBack();
            },
            wake: () => wakes++,
            isShown: () => shown,
            requestTimeoutMs: REQUEST_TIMEOUT_MS,
            pulseClock: {
                now: () => nowMs,
                every: (_intervalMs, tick) => {
                    ticks.add(tick);
                    return () => ticks.delete(tick);
                },
            },
        });
        await session.open();
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
    });

    afterEach(() => session.dispose());

    function pass(durationMs: number): void {
        for (const endMs = nowMs + durationMs; nowMs < endMs;) {
            nowMs += PULSE_INTERVAL_MS;
            for (const tick of [...ticks]) tick();
        }
    }

    function latest(): FakeProjectWorker {
        return spawned[spawned.length - 1];
    }

    async function startedAgain(count: number): Promise<void> {
        expect(await waitUntil(() => spawned.length === count && session.running)).toBe(true);
        await nextTask();
    }

    function modeIs(mode: EditorMode): void {
        latest().send({type: EDITOR_MESSAGE_TYPE, event: {kind: "modeChanged", mode, gameplayTicks: 0}});
    }

    for (const [way, stop] of [["fails", worker => worker.fail(FAILURE)], ["ends itself", worker => worker.end()]] as [string, (worker: FakeProjectWorker) => void][]) {
        test(`one whose worker ${way} is started again from the same build and says so`, async () => {
            stop(spawned[0]);
            expect([session.running, session.trouble, spawned[0].terminated]).toEqual([false, undefined, true]);
            await startedAgain(2);
            expect([changes, spawned.map(worker => worker.url)]).toEqual([["started", "stopped", "started"], [fakeWorkerUrl(1), fakeWorkerUrl(1)]]);
            expect(lines.filter(line => line.startsWith("error")).length).toBe(1);
        });
    }

    test("one that stops soon after goes back to the older scene, then stays stopped until it is started by hand", async () => {
        latest().fail(FAILURE);
        await startedAgain(2);
        latest().fail(FAILURE);
        await startedAgain(3);
        latest().fail(FAILURE);
        await nextTask();
        expect([changes, spawned.length, session.trouble]).toEqual([["started", "stopped", "started", "stopped", "startedFromOlder", "stopped"], 3, {kind: "stopped"}]);
        expect(lines.slice(-2).map(line => line.includes(STAYS_STOPPED) || line === STOPPED_LINE)).toEqual([true, true]);
        session.restart();
        await startedAgain(4);
        expect([changes.at(-1), session.trouble]).toEqual(["started", undefined]);
        latest().fail(FAILURE);
        await startedAgain(5);
        expect(changes.at(-1)).toBe("started");
    });

    test("one that stays stopped starts again with the next build, from the latest scene", async () => {
        for (const count of [2, 3]) {
            latest().fail(FAILURE);
            await startedAgain(count);
        }
        latest().fail(FAILURE);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(2)));
        await startedAgain(4);
        expect([latest().url, changes.at(-1)]).toEqual([fakeWorkerUrl(2), "started"]);
        latest().fail(FAILURE);
        await startedAgain(5);
        expect(changes.at(-1)).toBe("started");
    });

    test("one that ran for a while goes back to the latest scene each time", async () => {
        for (const count of [2, 3, 4]) {
            latest().fail(FAILURE);
            await startedAgain(count);
            pass(REPEATED_FAILURE_MS);
        }
        expect(changes.filter(change => change !== "stopped")).toEqual(["started", "started", "started", "started"]);
    });

    test("one that stops while its scene is brought back stopped soon, however long that takes", async () => {
        broughtBack = () => new Promise(() => undefined);
        latest().fail(FAILURE);
        await startedAgain(2);
        pass(REPEATED_FAILURE_MS);
        latest().fail(FAILURE);
        await startedAgain(3);
        expect(changes.at(-1)).toBe("startedFromOlder");
    });

    test("one that stops during play starts from the latest scene, however often", async () => {
        for (const count of [2, 3, 4]) {
            modeIs("play");
            latest().fail(FAILURE);
            await startedAgain(count);
        }
        expect(changes.filter(change => change !== "stopped")).toEqual(["started", "started", "started", "started"]);
        latest().fail(FAILURE);
        await startedAgain(5);
        expect(changes.at(-1)).toBe("startedFromOlder");
    });

    test("one that hangs while editing is noticed, then started again after 10 s", async () => {
        new RunningSystemWriter<string>(runningSystemMemory(), message => latest().send(message)).running(RUNNING_SYSTEM, name => name);
        latest().hanging = true;
        pass(PULSE_INTERVAL_MS + HANG_LIMITS.noticeMs);
        expect([session.trouble, wakes > 0]).toEqual([{kind: "hangs", silentMs: HANG_LIMITS.noticeMs, restartsItself: true, systemOrNone: RUNNING_SYSTEM, newCodeWaits: false, noticeIsDue: true}, true]);
        pass(HANG_LIMITS.restartMs - HANG_LIMITS.noticeMs);
        await startedAgain(2);
        expect([lines.includes(HUNG_LINE), spawned[0].terminated, session.trouble]).toEqual([true, true, undefined]);
    });

    test("one that hangs again right after counts from its last answer, so it goes back to the older scene", async () => {
        for (const count of [2, 3]) {
            latest().hanging = true;
            pass(PULSE_INTERVAL_MS + HANG_LIMITS.restartMs);
            await startedAgain(count);
        }
        expect(changes.at(-1)).toBe("startedFromOlder");
    });

    test("one that hangs during play goes on until someone restarts it", async () => {
        modeIs("play");
        latest().hanging = true;
        pass(PULSE_INTERVAL_MS + 3 * HANG_LIMITS.restartMs);
        expect([spawned.length, session.trouble]).toEqual([1, {kind: "hangs", silentMs: 3 * HANG_LIMITS.restartMs, restartsItself: false, systemOrNone: undefined, newCodeWaits: false, noticeIsDue: true}]);
        session.keepWaiting();
        expect(troubleIsNoticed(session.trouble)).toBe(false);
        session.restart();
        await startedAgain(2);
        expect([changes, spawned[0].terminated]).toEqual([["started", "stopped", "started"], true]);
    });

    test("new game code reaches a game that hangs or stops during its hot reload", async () => {
        latest().hanging = true;
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(2)));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        await nextTask();
        pass(PULSE_INTERVAL_MS + HANG_LIMITS.restartMs);
        await startedAgain(3);
        expect([spawned.map(worker => [worker.url, worker.terminated]), changes]).toEqual([[[fakeWorkerUrl(1), true], [fakeWorkerUrl(2), true], [fakeWorkerUrl(2), false]], ["started", "stopped", "started"]]);
        expect(lines.some(line => line.includes("Hot reload failed"))).toBe(false);
    });

    async function hangsWithNewCode(mode: EditorMode): Promise<void> {
        modeIs(mode);
        latest().hanging = true;
        pass(PULSE_INTERVAL_MS + HANG_LIMITS.noticeMs);
        session.keepWaiting();
        wakes = 0;
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(2)));
        expect(await waitUntil(() => wakes > 0)).toBe(true);
        expect([spawned.length, session.trouble]).toEqual([1, {kind: "hangs", silentMs: HANG_LIMITS.noticeMs, restartsItself: mode === "edit", systemOrNone: undefined, newCodeWaits: true, noticeIsDue: true}]);
    }

    test("new game code for one that hangs during play asks again at once, and starts when someone restarts it", async () => {
        await hangsWithNewCode("play");
        pass(HANG_LIMITS.restartMs);
        expect(spawned.length).toBe(1);
        session.restart();
        await startedAgain(2);
        expect([spawned.map(worker => worker.url), changes, session.trouble]).toEqual([[fakeWorkerUrl(1), fakeWorkerUrl(2)], ["started", "stopped", "started"], undefined]);
    });

    test("new game code for one that hangs while editing starts after the 10 s, whoever chose to wait before", async () => {
        await hangsWithNewCode("edit");
        pass(HANG_LIMITS.restartMs - HANG_LIMITS.noticeMs);
        await startedAgain(2);
        expect([latest().url, changes]).toEqual([fakeWorkerUrl(2), ["started", "stopped", "started"]]);
    });

    test("new game code for one that hangs and then answers is loaded with the scene as it is", async () => {
        await hangsWithNewCode("play");
        latest().answerAgain();
        expect(await waitUntil(() => changes.length === 2)).toBe(true);
        expect([latest().url, changes, session.trouble]).toEqual([fakeWorkerUrl(2), ["started", "reloaded"], undefined]);
    });

    test("new game code for one that is silent in a hidden tab waits for its answer without a word", async () => {
        shown = false;
        latest().hanging = true;
        pass(PULSE_INTERVAL_MS + HANG_LIMITS.noticeMs);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(2)));
        expect(await waitUntil(() => wakes > 0)).toBe(true);
        expect([spawned.length, session.trouble]).toEqual([1, undefined]);
        latest().answerAgain();
        await startedAgain(2);
        expect(latest().url).toBe(fakeWorkerUrl(2));
    });

    test("new game code is not lost when the game began to hang just before its hot reload", async () => {
        modeIs("play");
        pass(REPEATED_FAILURE_MS);
        latest().hanging = true;
        pass(PULSE_INTERVAL_MS);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(fakeWorkerUrl(2)));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        pass(HANG_LIMITS.noticeMs);
        expect(await waitUntil(() => spawned[1].terminated)).toBe(true);
        await nextTask();
        expect([spawned.length, lines.filter(line => line.startsWith("error"))]).toEqual([2, []]);
        session.restart();
        await startedAgain(3);
        expect(latest().url).toBe(fakeWorkerUrl(2));
    });

    test("one that cannot start again stays stopped and can be started by hand", async () => {
        starts = worker => worker.fail(FAILURE);
        latest().fail(FAILURE);
        expect(await waitUntil(() => spawned.length === 2 && session.trouble !== undefined)).toBe(true);
        expect([session.trouble, lines.at(-1)]).toEqual([{kind: "stopped"}, `error: Could not start ${FAKE_PROJECT_NAME}: ${FAILURE}`]);
        starts = worker => worker.ready();
        session.restart();
        await startedAgain(3);
    });

    test("nothing starts again once the session is closed", async () => {
        const world = latest();
        session.dispose();
        world.fail(FAILURE);
        session.restart();
        await nextTask();
        expect([spawned.length, ticks.size, session.trouble]).toEqual([1, 0, undefined]);
    });
});

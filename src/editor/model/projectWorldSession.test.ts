import {describe, expect, test} from "../../engine/testing/harness";
import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import type {GameTarget} from "../project/editorSettings";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import {PROJECT_API_PREFIX, PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import type {BuildProjectResult, RebuiltEvent} from "../project/projectServerApi";
import type {StreamingResponse, StreamReaderLike} from "../project/serverEvents";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorEvent} from "../editorProtocol";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";
import type {ProjectWorldChange} from "./projectPlayWorld";
import {NO_PROJECT_SERVER} from "./projectWorldOpening";
import {projectWorldTarget, ProjectWorldSession} from "./projectWorldSession";
import {EditorEventRelay} from "./editorEventRelay";
import type {EntityRemap} from "./editorSession";
import {BundleStackMapper} from "./stackMapper";

const PROJECT_PATH = "demo/2d";
const PROJECT_ID = "p1";
const PROJECT_NAME = "Demo";
const FIRST_WORKER_URL = `${PROJECT_API_PREFIX}${PROJECT_ID}/worker.js?v=1`;
const SECOND_WORKER_URL = `${PROJECT_API_PREFIX}${PROJECT_ID}/worker.js?v=2`;
const ENTITY_COUNT = 4;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const WAIT_LIMIT_MS = 2000;
const POLL_MS = 1;
const TERMINAL_CELLS: GameTarget = {target: "terminal", backend: "cells"};
const CAPABILITIES = {build: true, pickFolder: false, browse: false, showInFolder: false};
const VALID: ProjectManifestValidation = {ok: true, manifest: {name: PROJECT_NAME}};
const START_SCENE = "scenes/main.scene.json";
const LOADED_LINE = `info: Loaded ${PROJECT_NAME}: ${ENTITY_COUNT} entities`;
const RELOADED_LINE = `info: Reloaded the game code (${ENTITY_COUNT} entities carried over)`;
const AUTO_READY = true;
const MANUAL_READY = false;
const PROJECT_WORLD_BACKEND = "pixels";
const PROJECT_WORLD_TARGET: GameTarget = projectWorldTarget(PROJECT_WORLD_BACKEND);
const FAKE_CANVAS = {} as OffscreenCanvas;
const VIEW_WIDTH_PX = 64;
const VIEW_HEIGHT_PX = 48;
const PIXEL_BYTES = 4;
const APP_WORKER_URL = "http://localhost:4000/editor-app/main.web-pixels.worker.js";
const SERVER_ORIGIN = "http://localhost:4000";

interface ReadResult {
    readonly done: boolean;
    readonly value?: Uint8Array;
}

class EventStreamBody {
    private readonly chunks: Uint8Array[] = [];
    private waiting: ((result: ReadResult) => void) | undefined;
    public closed = false;

    public push(text: string): void {
        const chunk = new TextEncoder().encode(text);
        const waiting = this.waiting;
        this.waiting = undefined;
        if (waiting !== undefined) waiting({done: false, value: chunk});
        else this.chunks.push(chunk);
    }

    public close(): void {
        this.closed = true;
        this.waiting?.({done: true});
        this.waiting = undefined;
    }

    public getReader(): StreamReaderLike {
        return {
            read: () => {
                const chunk = this.chunks.shift();
                if (chunk !== undefined) return Promise.resolve({done: false, value: chunk});
                if (this.closed) return Promise.resolve({done: true});
                return new Promise<ReadResult>(resolve => this.waiting = resolve);
            },
        };
    }
}

type FakeResponse = HttpResponseLike & StreamingResponse;

function response(status: number, value: unknown, body: EventStreamBody | null = null): FakeResponse {
    const text = JSON.stringify(value);
    return {ok: status === HTTP_OK, status, body, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer};
}

class FakeProjectServer {
    public reachable = true;
    public validation: ProjectManifestValidation = VALID;
    public buildResult: BuildProjectResult = {workerUrl: FIRST_WORKER_URL, gameTarget: PROJECT_WORLD_TARGET, warnings: []};
    public readonly builtTargets: unknown[] = [];
    private readonly streams: EventStreamBody[] = [];

    public get openStreams(): number {
        return this.streams.filter(stream => !stream.closed).length;
    }

    public readonly fetch = async (url: string, init?: HttpRequestInit & {readonly signal?: AbortSignal}): Promise<FakeResponse> => {
        if (!this.reachable) throw new TypeError("connection refused");
        const route = url.slice(PROJECT_API_PREFIX.length);
        const body = typeof init?.body === "string" ? JSON.parse(init.body) as {readonly path?: string, readonly gameTarget?: unknown} : {};
        if (route === "capabilities") return response(HTTP_OK, CAPABILITIES);
        if (route === "open") return response(HTTP_OK, {id: PROJECT_ID, path: `/repo/${body.path}`, validation: this.validation});
        if (route === `${PROJECT_ID}/build`) {
            this.builtTargets.push(body.gameTarget);
            return response(HTTP_OK, this.buildResult);
        }
        if (route === `${PROJECT_ID}/events`) {
            const stream = new EventStreamBody();
            init?.signal?.addEventListener("abort", () => stream.close());
            this.streams.push(stream);
            return response(HTTP_OK, null, stream);
        }
        if (route === `${PROJECT_ID}/files`) return response(HTTP_OK, []);
        return response(HTTP_NOT_FOUND, {error: `no route ${route}`});
    };

    public send(eventName: string, data: unknown): void {
        for (const stream of this.streams) if (!stream.closed) stream.push(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    }
}

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = Date.now() + WAIT_LIMIT_MS;
    while (!condition()) {
        if (Date.now() > deadline) return false;
        await new Promise(done => setTimeout(done, POLL_MS));
    }
    return true;
}

interface Opened {
    readonly server: FakeProjectServer;
    readonly session: ProjectWorldSession;
    readonly lines: string[];
    readonly spawned: FakeProjectWorker[];
    readonly opening: Promise<boolean>;
    readonly events: EditorEvent[];
    readonly changes: ProjectWorldChange[];
    readonly remaps: EntityRemap[];
}

function consoleEvent(text: string): EditorEvent {
    return {kind: "console", level: "log", text, timeMs: 1};
}

function sendEditorEvent(worker: FakeProjectWorker, event: EditorEvent): void {
    worker.send({type: EDITOR_MESSAGE_TYPE, event});
}

function openSession(autoReady: boolean = AUTO_READY, server: FakeProjectServer = new FakeProjectServer(), stackMapperOrNone?: BundleStackMapper): Opened {
    const lines: string[] = [];
    const spawned: FakeProjectWorker[] = [];
    const events: EditorEvent[] = [];
    const changes: ProjectWorldChange[] = [];
    const remaps: EntityRemap[] = [];
    const session = new ProjectWorldSession({
        projectPath: PROJECT_PATH,
        backend: PROJECT_WORLD_BACKEND,
        createCanvas: () => FAKE_CANVAS,
        fetch: server.fetch,
        spawnWorker: url => {
            const worker = new FakeProjectWorker(url, ENTITY_COUNT);
            spawned.push(worker);
            if (autoReady) setTimeout(() => worker.ready(), 0);
            return worker;
        },
        report: (level, text) => lines.push(`${level}: ${text}`),
        onEvent: event => events.push(event),
        onWorldChanged: (change, remap) => {
            changes.push(change);
            remaps.push(remap);
        },
        ...(stackMapperOrNone === undefined ? {} : {stackMapper: stackMapperOrNone}),
    });
    return {server, session, lines, spawned, opening: session.open(), events, changes, remaps};
}

function rebuilt(workerUrl: string, gameTarget: GameTarget = PROJECT_WORLD_TARGET): RebuiltEvent {
    return {workerUrl, gameTarget, warnings: []};
}

describe("ProjectWorldSession (the editor app's run of the edited project's world)", () => {
    test("with no project server answering it says so and starts nothing", async () => {
        const server = new FakeProjectServer();
        server.reachable = false;
        const {lines, spawned, opening, session} = openSession(AUTO_READY, server);
        expect([await opening, session.services]).toEqual([false, undefined]);
        expect(lines).toEqual([`info: Project: ${PROJECT_PATH}`, "info: Connecting to the project server...", `error: ${NO_PROJECT_SERVER}`]);
        expect(spawned.length).toBe(0);
    });

    test("a folder that is not a project and a failing build are reported, and nothing starts", async () => {
        const notProject = new FakeProjectServer();
        notProject.validation = {ok: false, problems: ["no jsengine.project.json", "no entry"]};
        const invalid = openSession(AUTO_READY, notProject);
        expect(await invalid.opening).toBe(false);
        expect(invalid.lines[invalid.lines.length - 1]).toBe(`error: /repo/${PROJECT_PATH} is not a JsEngine project: no jsengine.project.json; no entry`);
        const failing = new FakeProjectServer();
        failing.buildResult = {errors: ["game.ts(3,1): error TS1005"]};
        const unbuilt = openSession(AUTO_READY, failing);
        expect(await unbuilt.opening).toBe(false);
        expect(unbuilt.lines.slice(-2)).toEqual([`info: Building ${PROJECT_NAME}...`, `error: Could not build ${PROJECT_NAME}:\ngame.ts(3,1): error TS1005`]);
        expect(invalid.spawned.length + unbuilt.spawned.length).toBe(0);
    });

    test("opens the project, builds it for the web pixels target, starts its editor worker and reports the entity count", async () => {
        const {server, lines, spawned, opening, session} = openSession();
        expect(await opening).toBe(true);
        expect([session.services?.name, session.services?.path]).toEqual([PROJECT_NAME, `/repo/${PROJECT_PATH}`]);
        expect(server.builtTargets).toEqual([PROJECT_WORLD_TARGET]);
        expect(spawned.map(worker => worker.url)).toEqual([FIRST_WORKER_URL]);
        expect(lines).toEqual([
            `info: Project: ${PROJECT_PATH}`,
            "info: Connecting to the project server...",
            `info: Building ${PROJECT_NAME}...`,
            `info: Starting ${PROJECT_NAME}...`,
            LOADED_LINE,
        ]);
        session.dispose();
    });

    test("a rebuilt event hot-reloads into a new worker carrying the snapshot over; other targets are ignored and build failures reported", async () => {
        const {server, lines, spawned, opening, session} = openSession();
        await opening;
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuilt(SECOND_WORKER_URL));
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect(spawned.map(worker => worker.url)).toEqual([FIRST_WORKER_URL, SECOND_WORKER_URL]);
        expect(spawned[0].requestedOps).toEqual(["listEntities", "exportSnapshot"]);
        expect(spawned[1].requestedOps).toEqual(["importSnapshot"]);
        expect(spawned.map(worker => worker.terminated)).toEqual([true, false]);
        server.send(PROJECT_EVENT_REBUILT, rebuilt(FIRST_WORKER_URL, TERMINAL_CELLS));
        server.send(PROJECT_EVENT_BUILD_FAILED, {errors: ["syntax error"]});
        expect(await waitUntil(() => lines.includes("error: The game code did not build:\nsyntax error"))).toBe(true);
        expect(spawned.length).toBe(2);
        session.dispose();
    });

    test("every editor worker bundle it starts, the hot-reloaded one included, is given to the stack mapper resolved against the app's own URL", async () => {
        const fetched: string[] = [];
        const stackMapper = new BundleStackMapper(APP_WORKER_URL, url => {
            fetched.push(url);
            return Promise.resolve(undefined);
        });
        const {server, lines, opening, session} = openSession(AUTO_READY, new FakeProjectServer(), stackMapper);
        await opening;
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuilt(SECOND_WORKER_URL));
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect(fetched).toEqual([`${SERVER_ORIGIN}${FIRST_WORKER_URL}`, `${SERVER_ORIGIN}${SECOND_WORKER_URL}`]);
        session.dispose();
    });

    test("a failed reload keeps the old world running and says so", async () => {
        const {server, lines, spawned, opening, session} = openSession();
        await opening;
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        spawned[0].failingOps.add("exportSnapshot");
        server.send(PROJECT_EVENT_REBUILT, rebuilt(SECOND_WORKER_URL));
        expect(await waitUntil(() => lines.some(line => line.startsWith("error: Hot reload failed, the previous game code keeps running: ")))).toBe(true);
        expect(spawned.length).toBe(1);
        expect(spawned[0].terminated).toBe(false);
        session.dispose();
    });

    test("a rebuild while the first world starts waits for it, and a world that failed to start is started again on the next rebuild", async () => {
        const {server, lines, spawned, session} = openSession(MANUAL_READY);
        expect(await waitUntil(() => spawned.length === 1 && server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuilt(SECOND_WORKER_URL));
        await new Promise(done => setTimeout(done, POLL_MS));
        expect(spawned.length).toBe(1);
        spawned[0].send({type: "error", message: "boom"});
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        expect(lines.includes(`error: Could not start ${PROJECT_NAME}: boom`)).toBe(true);
        spawned[1].ready();
        expect(await waitUntil(() => lines.includes(LOADED_LINE))).toBe(true);
        expect(spawned[1].url).toBe(SECOND_WORKER_URL);
        session.dispose();
    });

    test("the current world's frames feed the view, follow its size, and are acknowledged once replaced and shown", async () => {
        const {spawned, opening, session} = openSession();
        await opening;
        const frames = session.frames;
        frames.show(VIEW_WIDTH_PX, VIEW_HEIGHT_PX);
        expect(spawned[0].posted.at(-1)).toEqual({type: "resize", surface: {kind: "pixels", widthPx: VIEW_WIDTH_PX, heightPx: VIEW_HEIGHT_PX}});
        const first = {widthPx: 1, heightPx: 1, rgba: new Uint8ClampedArray(PIXEL_BYTES)};
        const second = {widthPx: 1, heightPx: 1, rgba: new Uint8ClampedArray(PIXEL_BYTES)};
        const firstBuffer = first.rgba.buffer;
        spawned[0].send({type: "pixelFrame", frame: first});
        spawned[0].send({type: "pixelFrame", frame: second});
        expect(frames.frame).toBe(second);
        const acknowledgements = () => spawned[0].posted.filter(message => (message as {type?: unknown}).type === "presented");
        expect(acknowledgements()).toEqual([]);
        frames.frameShown();
        expect(acknowledgements()).toEqual([{type: "presented", returnedBuffer: firstBuffer}]);
        session.dispose();
        expect(frames.frame).toBeUndefined();
    });

    test("frames from a world that is not the current one, like a world still being reloaded into, are released at once", async () => {
        const {server, lines, spawned, session} = openSession(MANUAL_READY);
        expect(await waitUntil(() => spawned.length === 1)).toBe(true);
        spawned[0].ready();
        expect(await waitUntil(() => lines.includes(LOADED_LINE) && server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuilt(SECOND_WORKER_URL));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        spawned[1].ready();
        spawned[1].send({type: "frame", frame: {width: 0, height: 0}});
        expect(session.frames.frame).toBeUndefined();
        expect(spawned[1].posted.at(-1)).toEqual({type: "presented"});
        session.dispose();
    });

    test("the current world's editor events reach onEvent, those sent before it was ready included, and follow a hot reload to the new world", async () => {
        const {server, lines, spawned, session, events, changes} = openSession(MANUAL_READY);
        expect(await waitUntil(() => spawned.length === 1)).toBe(true);
        sendEditorEvent(spawned[0], consoleEvent("early"));
        spawned[0].ready();
        expect(await waitUntil(() => lines.includes(LOADED_LINE) && server.openStreams > 0)).toBe(true);
        expect([events, changes]).toEqual([[consoleEvent("early")], ["started"]]);
        server.send(PROJECT_EVENT_REBUILT, rebuilt(SECOND_WORKER_URL));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        sendEditorEvent(spawned[1], consoleEvent("from the import"));
        spawned[1].ready();
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        sendEditorEvent(spawned[1], consoleEvent("after the reload"));
        expect(events).toEqual([consoleEvent("early"), consoleEvent("from the import"), consoleEvent("after the reload")]);
        expect(changes).toEqual(["started", "reloaded"]);
        session.dispose();
        expect(changes).toEqual(["started", "reloaded"]);
    });

    test("the editor session over the current world carries its client, the project's name, start scene, files and stack mapper, and a reload hands its entity remap on", async () => {
        const server = new FakeProjectServer();
        server.validation = {ok: true, manifest: {name: PROJECT_NAME, startScene: START_SCENE}};
        const stackMapper = new BundleStackMapper(APP_WORKER_URL, () => Promise.resolve(undefined));
        const relay = new EditorEventRelay();
        const {lines, session, remaps, opening} = openSession(AUTO_READY, server, stackMapper);
        expect(session.editorSessionOver(relay)).toBeUndefined();
        await opening;
        const first = session.editorSessionOver(relay)!;
        expect([first.project, first.events, first.stackMapper, await first.files.list()]).toEqual([{name: PROJECT_NAME, startScene: START_SCENE}, relay, stackMapper, []]);
        expect(await first.client.request({op: "listEntities"})).toEqual({entities: [1, 2, 3, 4], scenes: [], activeSceneId: 0, editedSceneIds: []});
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuilt(SECOND_WORKER_URL));
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect(session.editorSessionOver(relay)!.client).not.toBe(first.client);
        expect(remaps.map(remap => [...remap])).toEqual([[], [[1, 5], [2, 6], [3, 7], [4, 8]]]);
        session.dispose();
    });

    test("requests and input go to the current world; without one, requests reject and input is dropped, and a failed world says it stopped", async () => {
        const {spawned, opening, session, changes} = openSession();
        const keyDown: InputEvent = {type: "keyDown", key: Key.A, repeat: false, ...NO_MODIFIERS};
        session.sendInput([keyDown]);
        const rejection = await session.request({op: "setMode", mode: "play"}).then(() => undefined, (error: Error) => error.message);
        expect(rejection).toBe(PROJECT_WORLD_NOT_RUNNING);
        await opening;
        expect(session.running).toBe(true);
        await session.request({op: "step"});
        expect(spawned[0].requestedOps.at(-1)).toBe("step");
        session.sendInput([]);
        session.sendInput([keyDown]);
        expect(spawned[0].posted.filter(message => (message as {type?: unknown}).type === "inputEvents")).toEqual([{type: "inputEvents", events: [keyDown]}]);
        spawned[0].fail("uncaught in a system");
        expect(session.running).toBe(false);
        expect(changes).toEqual(["started", "stopped"]);
        session.dispose();
    });

    test("dispose closes the server events and terminates the world, and nothing is reported afterwards", async () => {
        const {server, lines, spawned, opening, session} = openSession();
        await opening;
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        const reported = lines.length;
        session.dispose();
        expect(spawned[0].terminated).toBe(true);
        expect(server.openStreams).toBe(0);
        spawned[0].fail("late failure");
        expect(lines.length).toBe(reported);
    });
});

import {AUDIO_CHANNEL_NAME, AUDIO_OPCODES, AUDIO_REPLY_OPCODES} from "../../engine/audio/audioCommands";
import {HostCommands} from "../../engine/hostCommands/hostCommands";
import type {HostCommandScope} from "../../engine/hostCommands/hostCommandScope";
import {HOST_COMMAND_SCOPE_OPCODES, hostedChannelOf} from "../../engine/hostCommands/hostCommandScopeNames";
import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryHostCommandPlayer} from "../../engine/testing/memoryHostCommandPlayer";
import {POLLED_ONCE} from "../../engine/tasks/runOptions";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {FETCH_RELAY_MESSAGE_TYPE} from "../project/fetchRelayProtocol";
import type {RelayableFetch, RelayableResponse} from "../project/fetchRelayServing";
import {GAME_VIEW_MESSAGE_TYPE} from "../project/gameViewProtocol";
import type {HttpRequestInit} from "../project/httpFetch";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {PROJECT_FILES_MESSAGE_TYPE} from "../project/projectFilesProtocol";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorldFrame} from "./projectWorldFrames";
import {ProjectWorldWorker} from "./projectWorldWorker";
import type {ProjectWorldWorkerStart} from "./projectWorldWorker";

const WORKER_URL = "/__project/p1/worker.js?v=1";
const ENTITY_COUNT = 4;
const SCENE_PATH = "scenes/main.scene.json";
const SCENE_ENTRY: ProjectEntry = {path: SCENE_PATH, kind: "file", size: 2, mtimeMs: 1};
const HIDDEN_PIXELS = {kind: "pixels", widthPx: 0, heightPx: 0};
const HIDDEN_CELLS = {kind: "cells", columns: 0, rows: 0};
const SHOWN_WIDTH = 320;
const SHOWN_HEIGHT = 180;
const RESIZED_WIDTH = 100;
const RESIZED_HEIGHT = 50;
const SMALLEST_CANVAS_PX = 1;
const PIXEL_BYTES = 4;
const BITMAP_PX = 2;
const FAKE_CANVAS = {} as OffscreenCanvas;
const LAUNCH_QUERY = "nesting-depth=1&project=demo%2F2d";
const CAPABILITIES_URL = "/__project/capabilities";
const EVENTS_URL = "/__project/p1/events";
const CAPABILITIES_TEXT = "{\"build\":true}";
const HTTP_OK = 200;
const FIRST_REQUEST_ID = 1;
const SECOND_REQUEST_ID = 2;
const FIRST_CHANNEL = 0;
const ONE_FIELD = 1;
const VOICE = 7;

interface CanvasRequest {
    readonly widthPx: number;
    readonly heightPx: number;
}

interface FetchCall {
    readonly url: string;
    readonly init: HttpRequestInit | undefined;
    answer(response: RelayableResponse): void;
}

function textResponse(text: string): RelayableResponse {
    const bytes = new TextEncoder().encode(text);
    return {ok: true, status: HTTP_OK, text: async () => text, arrayBuffer: async () => bytes.buffer};
}

function recordingFetch(calls: FetchCall[]): RelayableFetch {
    return (url, init) => new Promise(resolve => calls.push({url, init, answer: resolve}));
}

function relayRequest(requestId: number, url: string): unknown {
    return {type: FETCH_RELAY_MESSAGE_TYPE, kind: "request", requestId, url, init: {cache: "no-store"}};
}

function relayAnswersOf(worker: FakeProjectWorker): {readonly kind: unknown, readonly requestId: unknown, readonly text?: string}[] {
    return worker.posted
        .filter(message => (message as {type?: unknown}).type === FETCH_RELAY_MESSAGE_TYPE)
        .map(message => {
            const {kind, requestId, bytes} = message as {kind: unknown, requestId: unknown, bytes?: Uint8Array};
            return bytes === undefined ? {kind, requestId} : {kind, requestId, text: new TextDecoder().decode(bytes)};
        });
}

function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

function oneFileProject(): ProjectFileSystem {
    const unsupported = () => Promise.reject(new Error("read-only test project"));
    return {
        rootLabel: "project",
        list: async () => [SCENE_ENTRY],
        read: async () => new TextEncoder().encode("{}"),
        readText: async () => "{}",
        write: unsupported,
        remove: unsupported,
        rename: unsupported,
        makeDirectory: unsupported,
        onChange: () => () => undefined,
    };
}

interface Started {
    readonly spawned: readonly FakeProjectWorker[];
    readonly worker: FakeProjectWorker;
    readonly failures: string[];
    readonly received: ProjectWorldFrame[];
    readonly canvases: CanvasRequest[];
    readonly fetches: FetchCall[];
    readonly starting: Promise<ProjectWorldWorker>;
}

function startWorld(frames: ProjectWorldFrames = new ProjectWorldFrames("pixels"), launchQueryOrNone?: string, openHostCommandScope?: () => HostCommandScope): Started {
    const spawned: FakeProjectWorker[] = [];
    const failures: string[] = [];
    const received: ProjectWorldFrame[] = [];
    const canvases: CanvasRequest[] = [];
    const fetches: FetchCall[] = [];
    const start: ProjectWorldWorkerStart = {
        workerUrl: WORKER_URL,
        runMode: POLLED_ONCE,
        files: oneFileProject(),
        fetch: recordingFetch(fetches),
        frames,
        openHostCommandScope,
        spawnWorker: url => {
            const worker = new FakeProjectWorker(url, ENTITY_COUNT);
            spawned.push(worker);
            return worker;
        },
        createCanvas: (widthPx, heightPx) => {
            canvases.push({widthPx, heightPx});
            return FAKE_CANVAS;
        },
        onFrame: (_world, frame) => received.push(frame),
        onFailed: (_world, text) => failures.push(text),
        ...(launchQueryOrNone === undefined ? {} : {launchQuery: launchQueryOrNone}),
    };
    const starting = ProjectWorldWorker.start(start);
    return {spawned, worker: spawned[0], failures, received, canvases, fetches, starting};
}

function framesOf(backend: RenderBackendKind): ProjectWorldFrames {
    return new ProjectWorldFrames(backend);
}

async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
    try {
        await promise;
    } catch (error) {
        return error as Error;
    }
    throw new Error("expected the promise to reject");
}

describe("ProjectWorldWorker (an edited project's editor worker feeding a world view)", () => {
    test("spawns the build's worker, sends init with the view's surface (hidden until shown), serves its files and answers once it is ready", async () => {
        const {worker, starting} = startWorld();
        expect(worker.url).toBe(WORKER_URL);
        expect(worker.posted).toEqual([{type: "init", surface: HIDDEN_PIXELS, runMode: POLLED_ONCE}]);
        await nextTask();
        expect(worker.posted).toEqual([
            {type: "init", surface: HIDDEN_PIXELS, runMode: POLLED_ONCE},
            {type: PROJECT_FILES_MESSAGE_TYPE, kind: "listing", files: [{path: SCENE_PATH, size: SCENE_ENTRY.size, mtimeMs: SCENE_ENTRY.mtimeMs}]},
        ]);
        worker.ready();
        const world = await starting;
        expect((await world.client.request({op: "listEntities"})).entities.length).toBe(ENTITY_COUNT);
        world.dispose();
        expect(worker.terminated).toBe(true);
    });

    test("init says how the host runs the world, and each trigger is posted to the worker until it is disposed", async () => {
        const {worker, starting} = startWorld();
        worker.ready();
        const world = await starting;
        const triggers = () => worker.posted.filter(message => (message as {type?: unknown}).type === "trigger").length;
        world.trigger();
        world.trigger();
        expect(triggers()).toBe(2);
        world.dispose();
        world.trigger();
        expect(triggers()).toBe(2);
    });

    test("a cells view gets a cell surface; a gpu view asks for bitmap frames before init, then gets a pixel surface and a canvas at least 1 px wide", async () => {
        const cells = startWorld(framesOf("cells"));
        expect(cells.worker.posted[0]).toEqual({type: "init", surface: HIDDEN_CELLS, runMode: POLLED_ONCE});
        expect(cells.canvases).toEqual([]);
        cells.worker.ready();
        (await cells.starting).dispose();
        const hidden = startWorld(framesOf("gpu"));
        expect(hidden.worker.posted.slice(0, 2)).toEqual([
            {type: GAME_VIEW_MESSAGE_TYPE, kind: "sendBitmaps"},
            {type: "init", surface: HIDDEN_PIXELS, canvas: FAKE_CANVAS, runMode: POLLED_ONCE},
        ]);
        expect(hidden.canvases).toEqual([{widthPx: SMALLEST_CANVAS_PX, heightPx: SMALLEST_CANVAS_PX}]);
        const shownFrames = framesOf("gpu");
        shownFrames.show(SHOWN_WIDTH, SHOWN_HEIGHT);
        const shown = startWorld(shownFrames);
        expect(shown.canvases).toEqual([{widthPx: SHOWN_WIDTH, heightPx: SHOWN_HEIGHT}]);
        hidden.worker.ready();
        shown.worker.ready();
        (await hidden.starting).dispose();
        (await shown.starting).dispose();
    });

    test("a launch query rides on init, so the project's LaunchParameters see it, on every backend", async () => {
        const pixels = startWorld(framesOf("pixels"), LAUNCH_QUERY);
        const gpu = startWorld(framesOf("gpu"), LAUNCH_QUERY);
        expect(pixels.worker.posted[0]).toEqual({type: "init", surface: HIDDEN_PIXELS, runMode: POLLED_ONCE, query: LAUNCH_QUERY});
        expect(gpu.worker.posted[1]).toEqual({type: "init", surface: HIDDEN_PIXELS, canvas: FAKE_CANVAS, runMode: POLLED_ONCE, query: LAUNCH_QUERY});
        pixels.worker.ready();
        gpu.worker.ready();
        (await pixels.starting).dispose();
        (await gpu.starting).dispose();
    });

    test("the worker is resized whenever the view's surface changes, and not after it is disposed", async () => {
        const frames = framesOf("pixels");
        const {worker, starting} = startWorld(frames);
        frames.show(RESIZED_WIDTH, RESIZED_HEIGHT);
        frames.show(RESIZED_WIDTH, RESIZED_HEIGHT);
        frames.hide();
        const resizes = () => worker.posted.filter(message => (message as {type?: unknown}).type === "resize");
        expect(resizes()).toEqual([
            {type: "resize", surface: {kind: "pixels", widthPx: RESIZED_WIDTH, heightPx: RESIZED_HEIGHT}},
            {type: "resize", surface: HIDDEN_PIXELS},
        ]);
        worker.ready();
        (await starting).dispose();
        frames.show(SHOWN_WIDTH, SHOWN_HEIGHT);
        expect(resizes().length).toBe(2);
    });

    test("frames before ready are acknowledged at once; later ones go to onFrame and acknowledge when released", async () => {
        const {worker, received, starting} = startWorld();
        const early = {widthPx: 1, heightPx: 1, rgba: new Uint8ClampedArray(PIXEL_BYTES)};
        const earlyBuffer = early.rgba.buffer;
        worker.send({type: "pixelFrame", frame: early});
        expect(worker.posted.at(-1)).toEqual({type: "presented", returnedBuffer: earlyBuffer});
        worker.ready();
        const world = await starting;
        const cells = {width: 1, height: 1};
        worker.send({type: "frame", frame: cells});
        let closed = false;
        const bitmapFrame = {bitmap: {width: BITMAP_PX, height: BITMAP_PX, close: () => closed = true}, widthPx: BITMAP_PX, heightPx: BITMAP_PX};
        worker.send({type: GAME_VIEW_MESSAGE_TYPE, kind: "bitmapFrame", frame: bitmapFrame});
        expect(received.map(frame => frame.frame)).toEqual([cells, bitmapFrame]);
        received[0].release();
        expect(worker.posted.at(-1)).toEqual({type: "presented"});
        received[1].release();
        expect(closed).toBe(true);
        expect(worker.posted.at(-1)).toEqual({type: GAME_VIEW_MESSAGE_TYPE, kind: "presented"});
        world.dispose();
    });

    test("pixel frames carry their own screen unit; bitmap frames carry the last one the world reported", async () => {
        const {worker, received, starting} = startWorld(framesOf("gpu"));
        worker.ready();
        const world = await starting;
        const bitmapFrame = (): unknown => ({type: GAME_VIEW_MESSAGE_TYPE, kind: "bitmapFrame", frame: {bitmap: {close: () => undefined}, widthPx: BITMAP_PX, heightPx: BITMAP_PX}});
        worker.send(bitmapFrame());
        worker.send({type: "screenUnit", pixelsPerScreenUnitX: 2, pixelsPerScreenUnitY: 4});
        worker.send({type: "screenUnit", pixelsPerScreenUnitX: 0, pixelsPerScreenUnitY: 4});
        worker.send(bitmapFrame());
        worker.send({type: "pixelFrame", frame: {widthPx: 1, heightPx: 1, rgba: new Uint8ClampedArray(PIXEL_BYTES), pixelsPerScreenUnitX: 3, pixelsPerScreenUnitY: 6}});
        expect(received.map(frame => frame.screenUnit)).toEqual([undefined, {x: 2, y: 4}, {x: 3, y: 6}]);
        world.dispose();
    });

    test("input goes to the worker as one inputEvents message, and nothing is posted for no events or after dispose", async () => {
        const {worker, starting} = startWorld();
        worker.ready();
        const world = await starting;
        const focus = {type: "focus", focused: true} as const;
        world.sendInput([]);
        world.sendInput([focus]);
        world.dispose();
        world.sendInput([focus]);
        expect(worker.posted.filter(message => (message as {type?: unknown}).type === "inputEvents")).toEqual([{type: "inputEvents", events: [focus]}]);
    });

    test("the copy text and caret the world posts for its focused text field are kept on the world, including those sent before ready", async () => {
        const {worker, starting} = startWorld(framesOf("cells"));
        const caretRect = {x: 2, y: 1, width: 1, height: 1};
        worker.send({type: "textInputState", caretRect});
        worker.ready();
        const world = await starting;
        expect(world.textInput.caretRect).toEqual(caretRect);
        worker.send({type: "clipboardText", text: "picked"});
        worker.send({type: "textInputState", caretRect: null});
        expect([world.textInput.copyText, world.textInput.caretRect]).toEqual(["picked", null]);
        world.dispose();
    });

    test("the worker's relayed project server requests are answered with the host's fetch; one still running when the world is disposed is aborted and gets no answer", async () => {
        const {worker, fetches, starting} = startWorld();
        worker.send(relayRequest(FIRST_REQUEST_ID, CAPABILITIES_URL));
        worker.send(relayRequest(SECOND_REQUEST_ID, EVENTS_URL));
        expect(fetches.map(call => [call.url, call.init?.cache])).toEqual([[CAPABILITIES_URL, "no-store"], [EVENTS_URL, "no-store"]]);
        fetches[0].answer(textResponse(CAPABILITIES_TEXT));
        await nextTask();
        expect(relayAnswersOf(worker)).toEqual([
            {kind: "head", requestId: FIRST_REQUEST_ID},
            {kind: "chunk", requestId: FIRST_REQUEST_ID, text: CAPABILITIES_TEXT},
            {kind: "end", requestId: FIRST_REQUEST_ID},
        ]);
        worker.ready();
        const world = await starting;
        world.dispose();
        expect(fetches[1].init?.signal?.aborted).toBe(true);
        fetches[1].answer(textResponse(CAPABILITIES_TEXT));
        await nextTask();
        expect(relayAnswersOf(worker).length).toBe(3);
    });

    test("an error before ready rejects the start and terminates the worker; later failures go to onFailed until disposed", async () => {
        const broken = startWorld();
        broken.worker.send({type: "error", message: "entry demo/game.ts does not export startProject"});
        expect((await rejectionOf(broken.starting)).message).toBe("entry demo/game.ts does not export startProject");
        expect(broken.worker.terminated).toBe(true);
        const crashed = startWorld();
        crashed.worker.fail("worker script failed to load");
        expect((await rejectionOf(crashed.starting)).message).toBe("worker script failed to load");
        const running = startWorld();
        running.worker.ready();
        const world = await running.starting;
        running.worker.fail("uncaught in a system");
        running.worker.send({type: "quit"});
        expect(running.failures).toEqual(["uncaught in a system", "the game quit"]);
        world.dispose();
        running.worker.fail("after dispose");
        expect(running.failures.length).toBe(2);
    });

    test("a world's sounds and rumbles play through the host under a scope of its own, answers come back to it, and the scope closes with the world", async () => {
        const player = new MemoryHostCommandPlayer(), host = new HostCommands();
        host.player = player;
        const {worker, starting} = startWorld(undefined, undefined, () => host.openScope());
        worker.ready();
        const world = await starting;
        const sound = {type: "hostCommands", channels: [AUDIO_CHANNEL_NAME], records: Float64Array.of(FIRST_CHANNEL, AUDIO_OPCODES.stop, ONE_FIELD, VOICE), payloads: []};
        worker.send(sound);
        const [played] = player.played;
        expect([hostedChannelOf(played.channel), played.opcode, played.fields]).toEqual([AUDIO_CHANNEL_NAME, AUDIO_OPCODES.stop, [VOICE]]);
        host.receive({channel: played.channel, opcode: AUDIO_REPLY_OPCODES.voiceEnded, fields: [VOICE]});
        const reply = {channel: AUDIO_CHANNEL_NAME, opcode: AUDIO_REPLY_OPCODES.voiceEnded, fields: [VOICE]};
        expect(worker.posted.at(-1)).toEqual({type: "hostReply", reply});
        world.dispose();
        expect(player.played.at(-1)?.opcode).toBe(HOST_COMMAND_SCOPE_OPCODES.close);
        worker.send(sound);
        expect(player.played.length).toBe(2);
    });

    test("as a hosted worker it tells its listeners of each frame and of a failure before the session hears of it, and stop disposes it", async () => {
        const {worker, failures, starting} = startWorld();
        worker.ready();
        const world = await starting;
        let frames = 0;
        const failedBeforeSession: boolean[] = [];
        const stopFrames = world.onFrame(() => frames++);
        world.onFailed(error => failedBeforeSession.push((error as Error).message === "uncaught in a system" && failures.length === 0));
        worker.send({type: "frame", frame: {width: 1, height: 1}});
        worker.send({type: "frame", frame: {width: 2, height: 1}});
        stopFrames();
        worker.send({type: "frame", frame: {width: 3, height: 1}});
        worker.fail("uncaught in a system");
        expect([frames, failedBeforeSession]).toEqual([2, [true]]);
        world.stop();
        expect(worker.terminated).toBe(true);
    });
});

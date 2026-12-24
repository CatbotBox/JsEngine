import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask, waitUntil} from "../../engine/testing/promises";
import {POLLED_ONCE} from "../../engine/tasks/runOptions";
import type {GameTarget} from "../project/editorSettings";
import {PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_FILES_CHANGED, PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import type {RebuiltEvent} from "../project/projectServerApi";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorEvent} from "../editorProtocol";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {ProjectTargets} from "../../engine/project/projectTargets";
import {FAKE_PROJECT_NAME, FAKE_PROJECT_WORLD_TARGET, FakeProjectServer, fakeWorkerUrl, rebuiltEvent} from "./fakeProjectServer";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {GRAPHICS_RESTART_TEXTS} from "./hotReload";
import type {HeldControls} from "../project/heldControls";
import {ownerRightsOf} from "../project/ownerRights";
import type {ChoiceOptions} from "./editorPrompts";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {CONTROLS_NEED_THE_OWNER} from "./ownControls";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";
import type {ProjectWorldChange} from "./projectPlayWorld";
import {NO_PROJECT_SERVER} from "./projectWorldOpening";
import {ProjectWorldSession} from "./projectWorldSession";
import type {ProjectWorldSessionOptions} from "./projectWorldSession";
import {PIXELS_TARGET_ADVICE} from "./projectWorldWorker";
import {EditorEventRelay} from "./editorEventRelay";
import type {EntityRemap} from "./editorSession";
import {BundleStackMapper} from "./stackMapper";

const PROJECT_PATH = "demo/2d";
const PROJECT_NAME = FAKE_PROJECT_NAME;
const FIRST_WORKER_URL = fakeWorkerUrl(1);
const SECOND_WORKER_URL = fakeWorkerUrl(2);
const FIRST_EXTENSIONS_URL = "/api/projects/p1/editor-extensions.js?v=1";
const SECOND_EXTENSIONS_URL = "/api/projects/p1/editor-extensions.js?v=2";
const ENTITY_COUNT = 4;
const TERMINAL_CELLS: GameTarget = {target: "terminal", backend: "cells"};
const START_SCENE = "scenes/main.scene.json";
const LOADED_LINE = `info: Loaded ${PROJECT_NAME}: ${ENTITY_COUNT} entities`;
const RELOADED_LINE = `info: Reloaded the game code (${ENTITY_COUNT} entities carried over)`;
const AUTO_READY = true;
const MANUAL_READY = false;
const NO_STACK_MAPPER = undefined;
const NOBODY_ANSWERS: Pick<ProjectWorldSessionOptions, "prompts" | "ownerRights"> = {};
const PROJECT_WORLD_BACKEND = "pixels";
const PROJECT_WORLD_TARGET: GameTarget = FAKE_PROJECT_WORLD_TARGET;
const FAKE_CANVAS = {} as OffscreenCanvas;
const VIEW_WIDTH_PX = 64;
const VIEW_HEIGHT_PX = 48;
const PIXEL_BYTES = 4;
const SECOND_FRAME_BYTE = 255;
const APP_WORKER_URL = "http://localhost:4000/editor-app/main.web-pixels.worker.js";
const DEVICE_LOST_MESSAGE = {type: "gpuDeviceLost", message: "the WebGPU device was lost (unknown): the driver was reset"};
const NO_ADAPTER = "WebGPU is unavailable here (no WebGPU adapter is available)";
const TYPE_ERROR = "scripts/hud.ts:2:7 Type 'string' is not assignable to type 'number'.";
const OPENED_PIXEL_SCALE = 3;
const EDITED_PIXEL_SCALE = 2;
const SERVER_ORIGIN = "http://localhost:4000";

interface Opened {
    readonly server: FakeProjectServer;
    readonly session: ProjectWorldSession;
    readonly lines: string[];
    readonly spawned: FakeProjectWorker[];
    readonly opening: Promise<boolean>;
    readonly events: EditorEvent[];
    readonly changes: ProjectWorldChange[];
    readonly remaps: EntityRemap[];
    readonly typeErrors: (readonly string[] | undefined)[];
}

function extendedBuild(workerUrl: string, editorExtensionsUrl: string): RebuiltEvent {
    return {...rebuiltEvent(workerUrl), editorExtensionsUrl};
}

function consoleEvent(text: string): EditorEvent {
    return {kind: "console", level: "log", text, timeMs: 1};
}

function manifestWith(targets: ProjectTargets): Uint8Array {
    return new TextEncoder().encode(JSON.stringify({name: PROJECT_NAME, targets}));
}

function runModeOf(worker: FakeProjectWorker): unknown {
    return (worker.posted.find(message => (message as {type?: unknown}).type === "init") as {runMode?: unknown} | undefined)?.runMode;
}

function sendEditorEvent(worker: FakeProjectWorker, event: EditorEvent): void {
    worker.send({type: EDITOR_MESSAGE_TYPE, event});
}

function openSession(autoReady: boolean = AUTO_READY, server: FakeProjectServer = new FakeProjectServer(), stackMapperOrNone?: BundleStackMapper, loadEditorExtensions?: (bundleUrlOrNone: string | undefined) => Promise<void>, answering: Pick<ProjectWorldSessionOptions, "prompts" | "ownerRights"> = NOBODY_ANSWERS): Opened {
    const lines: string[] = [];
    const spawned: FakeProjectWorker[] = [];
    const events: EditorEvent[] = [];
    const changes: ProjectWorldChange[] = [];
    const remaps: EntityRemap[] = [];
    const typeErrors: (readonly string[] | undefined)[] = [];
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
        loadEditorExtensions,
        ...answering,
        onGameCodeBuilt: build => typeErrors.push(build.typeDiagnostics),
    });
    return {server, session, lines, spawned, opening: session.open(), events, changes, remaps, typeErrors};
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

    test("opens the project, builds it for the web pixels target, starts its editor worker, polled, and reports the entity count", async () => {
        const {server, lines, spawned, opening, session} = openSession();
        expect(await opening).toBe(true);
        expect([session.services?.name, session.services?.path]).toEqual([PROJECT_NAME, `/repo/${PROJECT_PATH}`]);
        expect(server.builtTargets).toEqual([PROJECT_WORLD_TARGET]);
        expect(spawned.map(worker => [worker.url, runModeOf(worker)])).toEqual([[FIRST_WORKER_URL, POLLED_ONCE]]);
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
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(SECOND_WORKER_URL));
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect(spawned.map(worker => worker.url)).toEqual([FIRST_WORKER_URL, SECOND_WORKER_URL]);
        expect(spawned[0].requestedOps).toEqual(["listEntities", "exportSnapshot"]);
        expect(spawned[1].requestedOps).toEqual(["importSnapshot"]);
        expect(spawned.map(worker => worker.terminated)).toEqual([true, false]);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(FIRST_WORKER_URL, TERMINAL_CELLS));
        server.send(PROJECT_EVENT_BUILD_FAILED, {errors: ["syntax error"]});
        expect(await waitUntil(() => lines.includes("error: The game code did not build:\nsyntax error"))).toBe(true);
        expect(spawned.length).toBe(2);
        session.dispose();
    });

    test("a rebuild that left the running game code as it is reloads nothing, but tells its type errors", async () => {
        const {server, lines, spawned, opening, session, typeErrors} = openSession();
        await opening;
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, {...rebuiltEvent(FIRST_WORKER_URL), typeDiagnostics: [TYPE_ERROR]});
        expect(await waitUntil(() => typeErrors.length === 2)).toBe(true);
        for (const build of [rebuiltEvent(SECOND_WORKER_URL), rebuiltEvent(SECOND_WORKER_URL)]) server.send(PROJECT_EVENT_REBUILT, build);
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        await nextTask();
        expect(spawned.map(worker => worker.url)).toEqual([FIRST_WORKER_URL, SECOND_WORKER_URL]);
        session.dispose();
    });

    for (const [changed, builtUrl] of [["unchanged", FIRST_WORKER_URL], ["changed", SECOND_WORKER_URL]] as const) {
        test(`a server that was started again gets the project opened and built again, and tells what changed on disk meanwhile; ${changed} game code`, async () => {
            const {server, lines, spawned, opening, session} = openSession();
            server.files.set(START_SCENE, new Uint8Array(1));
            await opening;
            const files = session.editorSessionOver(new EditorEventRelay())!.files;
            const changedPaths: string[] = [];
            files.onChange(change => changedPaths.push(...change.paths));
            await files.list();
            expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
            server.stop();
            expect(await waitUntil(() => session.serverTrouble === "away")).toBe(true);
            server.files.set(START_SCENE, new Uint8Array(2));
            server.buildResult = rebuiltEvent(builtUrl);
            server.startAgain();
            expect(await waitUntil(() => server.knowsProject)).toBe(true);
            expect(await waitUntil(() => server.builtTargets.length === 2)).toBe(true);
            expect([session.serverTrouble, changedPaths]).toEqual([undefined, [START_SCENE]]);
            if (builtUrl === SECOND_WORKER_URL) expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
            await nextTask();
            expect(spawned.map(worker => worker.url)).toEqual(builtUrl === FIRST_WORKER_URL ? [FIRST_WORKER_URL] : [FIRST_WORKER_URL, SECOND_WORKER_URL]);
            session.dispose();
        });
    }

    test("the opening build and each rebuild for the shown target tell their type errors", async () => {
        const server = new FakeProjectServer();
        server.buildResult = {...rebuiltEvent(FIRST_WORKER_URL), typeDiagnostics: [TYPE_ERROR]};
        const {opening, session, typeErrors, lines} = openSession(AUTO_READY, server);
        await opening;
        expect(typeErrors).toEqual([[TYPE_ERROR]]);
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, {...rebuiltEvent(FIRST_WORKER_URL, TERMINAL_CELLS), typeDiagnostics: [TYPE_ERROR]});
        server.send(PROJECT_EVENT_REBUILT, {...rebuiltEvent(SECOND_WORKER_URL), typeDiagnostics: []});
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect(typeErrors).toEqual([[TYPE_ERROR], []]);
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
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(SECOND_WORKER_URL));
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        expect(fetched).toEqual([`${SERVER_ORIGIN}${FIRST_WORKER_URL}`, `${SERVER_ORIGIN}${SECOND_WORKER_URL}`]);
        session.dispose();
    });

    test("a world is announced once its build's editor extensions are loaded, and a reload loads the new build's; a failed reload keeps them", async () => {
        const server = new FakeProjectServer(), loading: string[] = [];
        let finishLoading = (): void => undefined;
        server.buildResult = extendedBuild(FIRST_WORKER_URL, FIRST_EXTENSIONS_URL);
        const {opening, changes, lines, spawned, session} = openSession(AUTO_READY, server, NO_STACK_MAPPER, bundleUrlOrNone => {
            loading.push(String(bundleUrlOrNone));
            return new Promise(resolve => finishLoading = resolve);
        });
        expect(await waitUntil(() => loading.length === 1)).toBe(true);
        expect(changes).toEqual([]);
        finishLoading();
        await opening;
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, extendedBuild(SECOND_WORKER_URL, SECOND_EXTENSIONS_URL));
        expect(await waitUntil(() => loading.length === 2)).toBe(true);
        expect(changes).toEqual(["started"]);
        finishLoading();
        expect(await waitUntil(() => lines.includes(RELOADED_LINE))).toBe(true);
        spawned[1].failingOps.add("exportSnapshot");
        server.send(PROJECT_EVENT_REBUILT, extendedBuild(FIRST_WORKER_URL, FIRST_EXTENSIONS_URL));
        expect(await waitUntil(() => lines.some(line => line.startsWith("error: Hot reload failed")))).toBe(true);
        expect([loading, changes]).toEqual([[FIRST_EXTENSIONS_URL, SECOND_EXTENSIONS_URL], ["started", "reloaded"]]);
        session.dispose();
    });

    test("controls that somebody else changed are asked about once the world is there, stay off until the server has heard the yes, and are asked about again after the next change", async () => {
        const server = new FakeProjectServer(), loaded: (string | undefined)[] = [], worldsBefore: number[] = [];
        const changedBy = (who: string): HeldControls => ({revision: who, changes: [{who, path: "editor/controls.ts"}]});
        server.buildResult = {...extendedBuild(FIRST_WORKER_URL, FIRST_EXTENSIONS_URL), heldControls: changedBy("Ana")};
        const sayYes = <T>({choices}: ChoiceOptions<T>): Promise<T> => {
            worldsBefore.push(changes.length);
            return Promise.resolve(choices[0].value);
        };
        const {opening, session, changes} = openSession(AUTO_READY, server, NO_STACK_MAPPER, async bundleUrlOrNone => void loaded.push(bundleUrlOrNone), {prompts: {askForChoice: sayYes}, ownerRights: ownerRightsOf("key")});
        await opening;
        expect(await waitUntil(() => loaded.length === 2)).toBe(true);
        expect([loaded, server.allowedControls, worldsBefore]).toEqual([[undefined, FIRST_EXTENSIONS_URL], ["Ana"], [1]]);
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, {...extendedBuild(FIRST_WORKER_URL, SECOND_EXTENSIONS_URL), heldControls: changedBy("Ben")});
        expect(await waitUntil(() => loaded.length === 4)).toBe(true);
        expect([loaded.slice(2), server.allowedControls, worldsBefore]).toEqual([[undefined, SECOND_EXTENSIONS_URL], ["Ana", "Ben"], [1, 2]]);
        session.dispose();
    });

    test("a visitor's editor loads a shared project's controls whoever changed them, and one without the owner's key leaves them off", async () => {
        for (const [sharedProjectOnly, expected] of [[true, FIRST_EXTENSIONS_URL], [undefined, undefined]] as const) {
            const server = new FakeProjectServer(), loaded: (string | undefined)[] = [];
            server.capabilities = {...server.capabilities, sharedProjectOnly};
            server.buildResult = {...extendedBuild(FIRST_WORKER_URL, FIRST_EXTENSIONS_URL), heldControls: {revision: "Ana", changes: []}};
            const prompts = new RecordingEditorPrompts();
            const {opening, session, lines} = openSession(AUTO_READY, server, NO_STACK_MAPPER, async bundleUrlOrNone => void loaded.push(bundleUrlOrNone), {prompts});
            await opening;
            expect([prompts.askedTitles, loaded, lines.includes(`warn: ${CONTROLS_NEED_THE_OWNER}`), server.allowedControls]).toEqual([[], [expected], sharedProjectOnly !== true, []]);
            session.dispose();
        }
    });

    test("a guest, who only reads fields, gets no editor extensions", async () => {
        const server = new FakeProjectServer(), loaded: (string | undefined)[] = [];
        server.capabilities = {...server.capabilities, readOnlyGuest: true};
        server.buildResult = extendedBuild(FIRST_WORKER_URL, FIRST_EXTENSIONS_URL);
        const {opening, session} = openSession(AUTO_READY, server, NO_STACK_MAPPER, async bundleUrlOrNone => void loaded.push(bundleUrlOrNone));
        await opening;
        expect(loaded).toEqual([undefined]);
        session.dispose();
    });

    test("a world whose graphics device was lost starts again with its state; one lost again right after stays as it is and says so", async () => {
        const {lines, spawned, opening, session, changes} = openSession();
        await opening;
        spawned[0].send(DEVICE_LOST_MESSAGE);
        const restarted = `info: ${GRAPHICS_RESTART_TEXTS.done} (${ENTITY_COUNT} entities carried over)`;
        expect(await waitUntil(() => lines.includes(restarted))).toBe(true);
        expect(lines.slice(-3)).toEqual([`error: ${PROJECT_NAME} has no graphics: ${DEVICE_LOST_MESSAGE.message}`, `info: ${GRAPHICS_RESTART_TEXTS.starting}`, restarted]);
        expect([spawned.map(worker => worker.url), spawned[0].terminated, spawned[1].requestedOps, changes]).toEqual([[FIRST_WORKER_URL, FIRST_WORKER_URL], true, ["importSnapshot"], ["started", "reloaded"]]);
        spawned[1].send(DEVICE_LOST_MESSAGE);
        expect(lines.slice(-2)).toEqual([`error: ${PROJECT_NAME} has no graphics: ${DEVICE_LOST_MESSAGE.message}`, `error: ${GRAPHICS_RESTART_TEXTS.failed}`]);
        expect([spawned.length, spawned[1].terminated]).toEqual([2, false]);
        session.dispose();
    });

    test("a world without a graphics device says why it did not start", async () => {
        const {lines, spawned, opening, session} = openSession(MANUAL_READY);
        expect(await waitUntil(() => spawned.length === 1)).toBe(true);
        spawned[0].send({type: "gpuUnavailable", message: NO_ADAPTER});
        await opening;
        expect([lines.at(-1), session.running, spawned[0].terminated]).toEqual([`error: Could not start ${PROJECT_NAME}: ${NO_ADAPTER}; ${PIXELS_TARGET_ADVICE}`, false, true]);
        session.dispose();
    });

    test("a rebuild takes the place of a world that is still starting, which may hang, without calling that an error", async () => {
        const {server, lines, spawned, session} = openSession(MANUAL_READY);
        expect(await waitUntil(() => spawned.length === 1 && server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(SECOND_WORKER_URL));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
        expect([spawned[0].terminated, lines.filter(line => line.startsWith("error"))]).toEqual([true, []]);
        spawned[1].ready();
        expect(await waitUntil(() => lines.includes(LOADED_LINE))).toBe(true);
        expect([spawned[1].url, spawned.length]).toEqual([SECOND_WORKER_URL, 2]);
        session.dispose();
    });

    test("a session disposed while its world starts ends that world", async () => {
        const {spawned, session} = openSession(MANUAL_READY);
        expect(await waitUntil(() => spawned.length === 1)).toBe(true);
        session.dispose();
        expect(spawned[0].terminated).toBe(true);
    });

    test("a world that failed to start is started again on the next rebuild", async () => {
        const {server, lines, spawned, session} = openSession(MANUAL_READY);
        expect(await waitUntil(() => spawned.length === 1 && server.openStreams > 0)).toBe(true);
        spawned[0].send({type: "error", message: "boom"});
        expect(await waitUntil(() => lines.includes(`error: Could not start ${PROJECT_NAME}: boom`))).toBe(true);
        expect([spawned.length, session.trouble]).toEqual([1, {kind: "stopped"}]);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(SECOND_WORKER_URL));
        expect(await waitUntil(() => spawned.length === 2)).toBe(true);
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
        second.rgba.fill(SECOND_FRAME_BYTE);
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
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(SECOND_WORKER_URL));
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
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(SECOND_WORKER_URL));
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
        expect([first.project, first.events, await first.files.list()]).toEqual([{name: PROJECT_NAME, startScene: START_SCENE}, relay, []]);
        expect(await first.client.request({op: "listEntities"})).toEqual({entities: [1, 2, 3, 4], scenes: [], nextRecordIds: [], activeSceneId: 0, editedSceneIds: []});
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        server.send(PROJECT_EVENT_REBUILT, rebuiltEvent(SECOND_WORKER_URL));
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

    test("the pixel scale is the shown target's in the project's manifest, and follows a saved change of it", async () => {
        const server = new FakeProjectServer();
        server.validation = {ok: true, manifest: {name: PROJECT_NAME, targets: {web: {pixelScale: OPENED_PIXEL_SCALE}}}};
        const {opening, session} = openSession(AUTO_READY, server);
        expect(session.pixelScale).toBeUndefined();
        await opening;
        expect(session.pixelScale).toBe(OPENED_PIXEL_SCALE);
        expect(await waitUntil(() => server.openStreams > 0)).toBe(true);
        for (const [targets, pixelScale] of [[{web: {pixelScale: EDITED_PIXEL_SCALE}}, EDITED_PIXEL_SCALE], [{window: {pixelScale: OPENED_PIXEL_SCALE}}, undefined]] as const) {
            server.files.set(PROJECT_MANIFEST_FILE, manifestWith(targets));
            server.send(PROJECT_EVENT_FILES_CHANGED, {paths: [PROJECT_MANIFEST_FILE]});
            expect(await waitUntil(() => session.pixelScale === pixelScale)).toBe(true);
        }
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

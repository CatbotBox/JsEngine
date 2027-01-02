import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing";
import {SERVER_SENT_EVENT_HEARTBEAT_MS} from "../../hosts/desktop";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {createProjectServer} from "./projectServer";
import {errorText} from "../../engine/debugging/errorText";
import {externalOpenCommand, startExternalEditor} from "./externalEditor";
import type {ProjectServer} from "./projectServer";
import type {ToolchainOutput} from "./projectToolchain";
import {MAX_JSON_NESTING} from "../../engine/network/receivedJson";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {STARTER_SCENE_FILE} from "../project/newProjectTemplates";
import {EDITOR_SETTINGS_FILE} from "../project/editorSettings";
import type {GameTarget, NetworkPlaySettings} from "../project/editorSettings";
import {EDITOR_SETTINGS_UPDATE_METHOD, PROJECT_API_PREFIX, PROJECT_EVENT_FILES_CHANGED, PROJECT_EVENT_REBUILT, projectApiUrl} from "../project/projectServerApi";
import {ServerEventParser} from "../project/serverEventParser";
import {ServerEventStream, SILENCE_CHECK_INTERVAL_MS, SILENT_CHECKS_BEFORE_RECONNECTING} from "../project/serverEvents";
import {entityTagOf, ETAG_HEADER, IF_MATCH_HEADER, projectFileVersionOf} from "../project/projectFileVersions";
import type {ProjectFileConflictBody} from "../project/projectFileVersions";
import {OWNER_KEY_HEADER} from "../project/sharingApi";
import type {BlueprintReport} from "../project/blueprintReportApi";
import type {BuildProjectResult, FilesChangedEvent, GenerateProjectReport, OpenProjectResult, PackageResult, TargetFeatureReport, TargetReportResult} from "../project/projectServerApi";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import type {ToolchainServerEvents} from "./toolchainServerProcess";
import {parseToolchainRequest, toolchainReplyRecord} from "./toolchainServerProtocol";
import type {ToolchainRequest} from "./toolchainServerProtocol";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const ORIGIN = "http://localhost:8080";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_CONFLICT = 409;
const HTTP_INTERNAL_ERROR = 500;
const HTTP_SERVICE_UNAVAILABLE = 503;
const SERVER_SOURCE = "projectServer.ts:";
const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const WINDOW_GPU: GameTarget = {target: "window", backend: "gpu"};
const TWO_CLIENTS_ON_A_SLOW_LINK: NetworkPlaySettings = {clientCount: 2, oneWayLatencyMs: 75, jitterMs: 10, lossFraction: 0.02, retransmitDelayMs: 200};
const TOO_MANY_PLAY_CLIENTS = 5;
const LOSS_ABOVE_ONE = 1.5;
const BUN_STUB = "bun-stub";
const NEW_COMMAND = "new";
const NAME_ARGUMENT = "--name";
const FOLDERS_DELETED_DURING_LISTING = 100;
const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;
const UNAVAILABLE_REASON = "building project code needs the JsEngine source tree; start the editor from the repository";
const ENGINE_PACKAGE = "@jsengine/engine";
const ENGINE_WORKSPACE = "src/engine";
const DIRECTORY_LINK_TYPE = "junction";
const DOM_PROBLEM_REPORT: TargetFeatureReport = {
    ok: false,
    target: "terminal",
    bundles: [{
        bundle: "game terminal",
        target: "terminal",
        modules: 12,
        problems: [{symbol: "document", file: "src/hud.ts", line: 4, column: 9, missing: {anyOf: [], allOf: ["dom"]}, chain: ["src/main.ts", "src/hud.ts"]}],
    }],
    errors: [],
};

const GENERATED: GenerateProjectReport = {ok: true, written: ["generated/game.ts"], unchanged: [], warnings: ["Spawner.rate: unsupported type"]};
const BLUEPRINT_PATH = "blueprints/mover.blueprint.json";
const BLUEPRINT_TEXT = "{\"format\": \"jsengine-blueprint\"}\n";
const BLUEPRINT_REPORT: BlueprintReport = {
    paletteKey: "sequence-palette",
    palette: [{title: "Sequence", category: "Flow", type: "flow.sequence", values: {}, pins: [{name: "in", direction: "in", type: "exec"}]}],
    nodes: [{id: "steps", title: "Sequence", category: "Flow", pins: [{name: "in", direction: "in", type: "exec"}]}],
    problems: [{nodeId: "steps", subject: "steps.then0", message: "links to nothing"}],
    generatedFile: "generated/blueprints/mover.ts",
    nodeMap: [{nodeId: "steps", firstLine: 4, lastLine: 6}],
};
const TOOLCHAIN_SERVER_EXITED = "jsengine toolchain-server exited with 1";
const SOURCE_CHANGE_NOTICE_MS = 5_000;
const REWRITE_INTERVAL_MS = 200;
const POLL_INTERVAL_MS = 20;
const WATCH_MARKER = "watched";
const WATCH_MARKER_INTERVAL_MS = 500;
const WATCHING_TEST_TIMEOUT_MS = 20_000;
const UNFINISHED_SAVE = ".jsengine-0123456789abcdef.saving";
const LONG_AGO = new Date(0);
const SIMULTANEOUS_SAVE_ROUNDS = 10;
const SAVED_TEXT = "{\"name\": \"Saved\"}";

interface FakeToolchainServer {
    readonly requests: ToolchainRequest[];
    readonly events: ToolchainServerEvents;
    killed: boolean;
}

type ToolchainServerAnswer = (request: ToolchainRequest, fake: FakeToolchainServer) => void;

let folder = "";
let checkout = "";
let server: ProjectServer;
let openedExternally: string[] = [];

function request(route: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set(OWNER_KEY_HEADER, server.ownerKey.value);
    return server.handle(new Request(`${ORIGIN}/__project/${route}`, {...init, headers}));
}

function post(route: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    return request(route, {method: "POST", body: JSON.stringify(body), headers: {"Content-Type": "application/json", ...headers}});
}

function patch(route: string, body: unknown): Promise<Response> {
    return request(route, {method: EDITOR_SETTINGS_UPDATE_METHOD, body: JSON.stringify(body), headers: {"Content-Type": "application/json"}});
}

async function opened(target: string): Promise<OpenProjectResult> {
    return await (await post("open", {path: target})).json() as OpenProjectResult;
}

function writeWhatNewWrites(args: readonly string[]): void {
    if (args[0] !== NEW_COMMAND) return;
    const target = args[1];
    fs.mkdirSync(path.join(target, path.dirname(STARTER_SCENE_FILE)), {recursive: true});
    fs.writeFileSync(path.join(target, PROJECT_MANIFEST_FILE), JSON.stringify({name: args[args.indexOf(NAME_ARGUMENT) + 1], startScene: STARTER_SCENE_FILE}));
    fs.writeFileSync(path.join(target, STARTER_SCENE_FILE), JSON.stringify({format: "jsengine-scene", version: 3, entities: []}));
}

function serverWithToolchain(respond: (args: readonly string[]) => Promise<ToolchainOutput>): string[][] {
    server.close();
    const runs: string[][] = [];
    server = createProjectServer({repoRoot: checkout, bun: {path: BUN_STUB}, browse: false, allowedHostnames: ["localhost"], runToolchain: async (_repoRoot, _bunPath, args) => {
        runs.push([...args]);
        const output = await respond(args);
        if (output.exitCode === EXIT_SUCCESS) writeWhatNewWrites(args);
        return output;
    }});
    return runs;
}

function newRun(target: string, name: string, template: string): string[] {
    return [NEW_COMMAND, target, NAME_ARGUMENT, name, "--template", template];
}

function serverWithToolchainServer(answer: ToolchainServerAnswer): FakeToolchainServer[] {
    server.close();
    const started: FakeToolchainServer[] = [], {ownerKey} = server;
    server = createProjectServer({
        ownerKey,
        repoRoot: checkout,
        bun: {path: BUN_STUB},
        browse: false,
        allowedHostnames: ["localhost"],
        runToolchain: async (_repoRoot, _bunPath, args) => {
            writeWhatNewWrites(args);
            return {stdout: "", stderr: "", exitCode: EXIT_SUCCESS};
        },
        startToolchainServer: (_repoRoot, _bunPath, events) => {
            const fake: FakeToolchainServer = {requests: [], events, killed: false};
            started.push(fake);
            return {
                write: text => {
                    const parsed = parseToolchainRequest(text);
                    if (!parsed.ok) throw new Error(parsed.problem);
                    fake.requests.push(parsed.request);
                    setTimeout(() => answer(parsed.request, fake), 0);
                },
                kill: () => {
                    fake.killed = true;
                },
            };
        },
    });
    return started;
}

function replyTo(request: ToolchainRequest, fake: FakeToolchainServer, report: unknown): void {
    fake.events.stdout(toolchainReplyRecord({id: request.id, report}));
}

function writeBundle(): string {
    const bundle = path.join(checkout, "editor.web-pixels.worker.js");
    fs.writeFileSync(bundle, "export {};");
    return bundle;
}

function builtReport(bundlePath: string): unknown {
    return {ok: true, bundlePath, inputs: [bundlePath], warnings: [], generatedFiles: []};
}

async function createProject(name: string): Promise<OpenProjectResult> {
    return await (await post("create", {path: folder, name})).json() as OpenProjectResult;
}

async function buildProject(id: string, body: unknown = {}): Promise<BuildProjectResult> {
    return await (await post(`${id}/build`, body)).json() as BuildProjectResult;
}

async function generateProject(id: string): Promise<GenerateProjectReport> {
    return await (await post(`${id}/generate`, {})).json() as GenerateProjectReport;
}

function makeCheckout(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-checkout-"));
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({name: "jsengine", workspaces: [ENGINE_WORKSPACE]}));
    fs.mkdirSync(path.join(root, ENGINE_WORKSPACE), {recursive: true});
    fs.writeFileSync(path.join(root, ENGINE_WORKSPACE, "package.json"), JSON.stringify({name: ENGINE_PACKAGE}));
    return root;
}

function writeManifest(): void {
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Game"}));
}

function linkToCheckout(): void {
    const link = path.join(folder, "node_modules", ...ENGINE_PACKAGE.split("/"));
    fs.mkdirSync(path.dirname(link), {recursive: true});
    fs.symlinkSync(path.join(checkout, ENGINE_WORKSPACE), link, DIRECTORY_LINK_TYPE);
}

function passingReport(target: ProjectTarget): TargetFeatureReport {
    return {ok: true, target, bundles: [{bundle: `${target}.js`, target, modules: 3, problems: []}], errors: []};
}

function requestedTargetOf(args: readonly string[]): ProjectTarget {
    return args[args.indexOf("--target") + 1] as ProjectTarget;
}

async function targetReport(id: string, target: unknown): Promise<TargetReportResult> {
    return await (await post(`${id}/target-report`, {target})).json() as TargetReportResult;
}

async function becomesTrue(condition: () => boolean, withinMs: number): Promise<boolean> {
    const deadline = Date.now() + withinMs;
    while (!condition() && Date.now() < deadline) await new Promise(resolvePoll => setTimeout(resolvePoll, POLL_INTERVAL_MS));
    return condition();
}

async function rewrittenUntil(file: string, text: string, noticed: () => boolean, withinMs: number): Promise<boolean> {
    const deadline = Date.now() + withinMs;
    while (!noticed() && Date.now() < deadline) {
        fs.writeFileSync(file, text);
        await becomesTrue(noticed, REWRITE_INTERVAL_MS);
    }
    return noticed();
}

function changesIn(response: Response): {next(): Promise<FilesChangedEvent>} {
    const reader = response.body!.getReader();
    const parser = new ServerEventParser();
    const decoder = new TextDecoder();
    const changes: FilesChangedEvent[] = [];
    return {
        next: async () => {
            while (changes.length === 0) {
                const {done, value} = await reader.read();
                if (done) throw new Error("the event stream ended");
                for (const event of parser.push(decoder.decode(value, {stream: true}))) {
                    if (event.name === PROJECT_EVENT_FILES_CHANGED) changes.push(JSON.parse(event.data) as FilesChangedEvent);
                }
            }
            return changes.shift()!;
        },
    };
}

interface FollowedChanges {
    next(): Promise<readonly string[]>;
    nextEvent(): Promise<FilesChangedEvent>;
}

async function changesOf(id: string): Promise<FollowedChanges> {
    const events = changesIn(await request(`${id}/events`));
    const changes: FollowedChanges = {next: async () => (await events.next()).paths, nextEvent: () => events.next()};
    const markers: string[] = [];
    const reported = new Set<string>();
    const writeMarker = () => {
        markers.push(`${WATCH_MARKER}${markers.length}`);
        fs.writeFileSync(path.join(folder, markers[markers.length - 1]), "");
    };
    const readReport = async () => {
        for (const changed of await changes.next()) reported.add(changed);
    };
    writeMarker();
    const repeating = setInterval(writeMarker, WATCH_MARKER_INTERVAL_MS);
    try {
        while (!markers.some(marker => reported.has(marker))) await readReport();
    } finally {
        clearInterval(repeating);
    }
    while (!reported.has(markers[markers.length - 1])) await readReport();
    return changes;
}

async function packaged(id: string): Promise<PackageResult> {
    return await (await post(`${id}/package`, {})).json() as PackageResult;
}

beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-project-"));
    checkout = makeCheckout();
    openedExternally = [];
    server = createProjectServer({
        bun: {unavailableReason: "no bun in tests"},
        browse: true,
        allowedHostnames: ["localhost"],
        openExternally: async absolutePath => {
            openedExternally.push(absolutePath);
        },
    });
});

afterEach(() => {
    server.close();
    fs.rmSync(folder, {recursive: true, force: true});
    fs.rmSync(checkout, {recursive: true, force: true});
});

describe("project server", () => {
    test("gives several signs of life before an editor takes it for gone", () => {
        expect(SILENCE_CHECK_INTERVAL_MS * (SILENT_CHECKS_BEFORE_RECONNECTING - 1) >= SERVER_SENT_EVENT_HEARTBEAT_MS * 3).toBe(true);
    });

    test("capabilities say why building is unavailable", async () => {
        const capabilities = await (await request("capabilities")).json();
        expect(capabilities.build).toBe(false);
        expect(capabilities.pickFolder).toBe(false);
        expect(capabilities.browse).toBe(true);
        expect(typeof capabilities.buildUnavailableReason).toBe("string");
    });

    test("an empty folder opens with problems, and create makes the project there through jsengine new, links it and opens it", async () => {
        const runs = serverWithToolchain(async () => ({stdout: "", stderr: "", exitCode: EXIT_SUCCESS}));
        const empty = await opened(folder);
        expect(empty.validation.ok).toBe(false);
        const created = await (await post("create", {path: folder, name: "Starter"})).json() as OpenProjectResult;
        expect(created.validation).toEqual({ok: true, manifest: {name: "Starter", startScene: STARTER_SCENE_FILE}});
        expect(created.id).toBe(empty.id);
        expect(runs).toEqual([newRun(folder, "Starter", "empty"), ["link", "--project", created.path]]);
    });

    test("create passes the chosen template on, and a folder starting with ~ is in the home folder", async () => {
        const runs = serverWithToolchain(async () => ({stdout: "", stderr: "", exitCode: EXIT_SUCCESS}));
        await post("create", {path: folder, name: "Mover", template: "2d"});
        expect(runs[0]).toEqual(newRun(folder, "Mover", "2d"));
        const homeRuns = serverWithToolchain(async () => ({stdout: "", stderr: "jsengine: stopped\n", exitCode: EXIT_USAGE}));
        await post("create", {path: "~/jsengine-never-made", name: "Home"});
        expect(homeRuns[0][1]).toBe(path.join(os.homedir(), "jsengine-never-made"));
    });

    test("create answers with what jsengine new refused, without its jsengine: prefix", async () => {
        const refusal = `${folder} is not empty (it holds notes.txt); a new project needs an empty folder: pick an empty folder or a new folder name`;
        serverWithToolchain(async () => ({stdout: "", stderr: `jsengine: ${refusal}\n`, exitCode: EXIT_FAILURE}));
        const created = await post("create", {path: folder, name: "Taken"});
        expect(created.status).toBe(HTTP_CONFLICT);
        expect((await created.json()).error).toBe(refusal);
    });

    test("create refuses a template it does not know, and says why it cannot run without the toolchain", async () => {
        const unknown = await post("create", {path: folder, name: "Game", template: "4d"});
        expect(unknown.status).toBe(HTTP_BAD_REQUEST);
        expect((await unknown.json()).error).toBe(`"template" must be one of empty, 2d, 3d; got "4d"`);
        const withoutToolchain = await post("create", {path: folder, name: "Game"});
        expect(withoutToolchain.status).toBe(HTTP_INTERNAL_ERROR);
        expect((await withoutToolchain.json()).error.includes("jsengine new")).toBe(true);
        expect(fs.readdirSync(folder)).toEqual([]);
    });

    test("opening links a folder to this checkout through jsengine link once it is a project, and not again when it is linked", async () => {
        const runs = serverWithToolchain(async () => ({stdout: "", stderr: "", exitCode: EXIT_SUCCESS}));
        expect((await opened(folder)).validation.ok).toBe(false);
        expect([runs, fs.readdirSync(folder)]).toEqual([[], []]);
        writeManifest();
        const {path: projectFolder} = await opened(folder);
        expect(runs).toEqual([["link", "--project", projectFolder]]);
        linkToCheckout();
        expect((await post("open", {path: folder})).status).toBe(HTTP_OK);
        expect(runs.length).toBe(1);
    });

    test("a project that holds another one it lists opens, and one that lists a missing folder says so", async () => {
        const listed = (projects: readonly string[]): void => fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Outer", projects}));
        fs.mkdirSync(path.join(folder, "previews", "sparks"), {recursive: true});
        fs.writeFileSync(path.join(folder, "previews", "sparks", PROJECT_MANIFEST_FILE), JSON.stringify({name: "Sparks"}));
        listed(["previews/sparks"]);
        expect((await opened(folder)).validation).toEqual({ok: true, manifest: {name: "Outer", projects: ["previews/sparks"]}});
        listed(["previews/smoke"]);
        expect((await opened(folder)).validation).toEqual({ok: false, problems: [`"projects[0]" names previews/smoke, which does not exist in the project folder`]});
    });

    test("a link that fails answers create and open with the toolchain's output", async () => {
        serverWithToolchain(async args => args[0] === NEW_COMMAND
            ? {stdout: "", stderr: "", exitCode: EXIT_SUCCESS}
            : {stdout: "", stderr: "bun install could not reach the engine checkout\n", exitCode: EXIT_FAILURE});
        for (const failed of [await post("create", {path: folder, name: "Unlinked"}), await post("open", {path: folder})]) {
            expect(failed.status).toBe(HTTP_INTERNAL_ERROR);
            expect((await failed.json()).error.includes("bun install could not reach the engine checkout")).toBe(true);
        }
        expect(fs.existsSync(path.join(folder, PROJECT_MANIFEST_FILE))).toBe(true);
    });

    test("files can be listed, written, read, renamed and removed inside the folder", async () => {
        const {id} = await opened(folder);
        expect((await request(`${id}/file/assets/a%20b.txt`, {method: "PUT", body: "hello"})).status).toBe(HTTP_OK);
        expect((await post(`${id}/mkdir`, {path: "empty/inner"})).status).toBe(HTTP_OK);
        expect(await (await request(`${id}/file/assets/a%20b.txt`)).text()).toBe("hello");
        expect((await post(`${id}/rename`, {moves: [{from: "assets/a b.txt", to: "moved/c.txt"}]})).status).toBe(HTTP_OK);
        const listing = await (await request(`${id}/files`)).json() as {path: string, kind: string, size: number}[];
        expect(listing.map(entry => `${entry.kind} ${entry.path} ${entry.size}`)).toEqual([
            "directory assets 0",
            "directory empty 0",
            "directory empty/inner 0",
            "directory moved 0",
            "file moved/c.txt 5",
        ]);
        expect((await request(`${id}/file/moved`, {method: "DELETE"})).status).toBe(HTTP_OK);
        expect((await request(`${id}/file/moved/c.txt`)).status).toBe(HTTP_NOT_FOUND);
    });

    test("folders deleted while the files are listed do not fail the listing", async () => {
        const {id} = await opened(folder);
        const deleted = Array.from({length: FOLDERS_DELETED_DURING_LISTING}, (_, index) => path.join(folder, `deleted${index}`));
        for (const target of deleted) {
            fs.mkdirSync(target);
            fs.writeFileSync(path.join(target, "notes.txt"), "");
        }
        const statuses = new Set<number>();
        for (const target of deleted) {
            const listing = request(`${id}/files`);
            await fs.promises.rm(target, {recursive: true});
            statuses.add((await listing).status);
        }
        expect([...statuses]).toEqual([HTTP_OK]);
    });

    test("file-uses lists the data files and the lines of code that name a file, or any file in a folder; paths must be a list of texts", async () => {
        const CUBE = "models/cube.obj", naming = JSON.stringify({path: CUBE});
        const texts = {[CUBE]: "", "scenes/a.scene.json": naming, "scenes/b.scene.json": "{}", "scripts/a.ts": `\nload("${CUBE}");`, "dist/a.scene.json": naming, "inner/jsengine.project.json": naming, "inner/a.scene.json": naming};
        for (const [name, text] of Object.entries(texts)) {
            fs.mkdirSync(path.dirname(path.join(folder, name)), {recursive: true});
            fs.writeFileSync(path.join(folder, name), text);
        }
        const {id} = await opened(folder);
        const version = await projectFileVersionOf(fs.readFileSync(path.join(folder, "scenes/a.scene.json"))), uses = {dataFiles: [{path: "scenes/a.scene.json", version}], codeLines: [{path: "scripts/a.ts", line: 2}], unsavedEdits: []};
        expect(await Promise.all([[CUBE], ["models"], ["scenes"]].map(async paths => await (await post(`${id}/file-uses`, {paths})).json()))).toEqual([uses, uses, {dataFiles: [], codeLines: [], unsavedEdits: []}]);
        expect((await post(`${id}/file-uses`, {paths: CUBE})).status).toBe(HTTP_BAD_REQUEST);
    });

    describe("a project inside the project's folder", () => {
        const INNER_MANIFEST = `games/inner/${PROJECT_MANIFEST_FILE}`;

        beforeEach(() => {
            fs.mkdirSync(path.join(folder, "games", "inner", "scripts"), {recursive: true});
            fs.writeFileSync(path.join(folder, INNER_MANIFEST), "{}");
            fs.writeFileSync(path.join(folder, "games", "inner", "scripts", "main.ts"), "");
            fs.writeFileSync(path.join(folder, "games", "notes.txt"), "");
        });

        test("is listed as a folder without its files", async () => {
            const {id} = await opened(folder);
            const listing = await (await request(`${id}/files`)).json() as {path: string, isOtherProject?: boolean}[];
            expect(listing.map(entry => [entry.path, entry.isOtherProject])).toEqual([["games", undefined], ["games/inner", true], ["games/notes.txt", undefined]]);
        });

        test("is not deleted with a folder around it, nor by itself; what is around it is", async () => {
            const {id} = await opened(folder);
            for (const route of ["games", "games/inner"]) {
                const refused = await request(`${id}/file/${route}`, {method: "DELETE"});
                expect([refused.status, (await refused.json() as {error: string}).error]).toEqual([HTTP_FORBIDDEN, `${route} is not deleted: games/inner is another project`]);
            }
            expect((await request(`${id}/file/games/notes.txt`, {method: "DELETE"})).status).toBe(HTTP_OK);
            expect([fs.existsSync(path.join(folder, "games", "notes.txt")), fs.existsSync(path.join(folder, INNER_MANIFEST))]).toEqual([false, true]);
        });

        test("tells nobody of the outer one about its changes, except that it is a project now", async () => {
            const {id} = await opened(folder);
            const changes = await changesOf(id);
            fs.writeFileSync(path.join(folder, "games", "inner", "scripts", "main.ts"), "changed");
            fs.writeFileSync(path.join(folder, INNER_MANIFEST), "{ }");
            fs.writeFileSync(path.join(folder, "games", "notes.txt"), "changed");
            const reported = new Set<string>();
            while (!reported.has("games/notes.txt") || !reported.has(INNER_MANIFEST)) for (const changed of await changes.next()) reported.add(changed);
            expect([...reported].filter(changed => changed.includes("scripts"))).toEqual([]);
        });
    });

    describe("renaming with updates", () => {
        const CUBE = "models/cube.obj", BOX = "models/box.obj", SCENES = ["scenes/a.scene.json", "scenes/b.scene.json"];
        const moves = [{from: CUBE, to: BOX}];

        function textOf(name: string): string {
            return fs.readFileSync(path.join(folder, name), "utf8");
        }

        function writeCubeAndScenes(): void {
            for (const [name, text] of [[CUBE, "cube"], ...SCENES.map(scene => [scene, `{"mesh": "${CUBE}"}`])]) {
                fs.mkdirSync(path.dirname(path.join(folder, name)), {recursive: true});
                fs.writeFileSync(path.join(folder, name), text);
            }
        }

        test("writes the files that use it, answers which, and tells the editors all of it at once", async () => {
            writeCubeAndScenes();
            const {id} = await opened(folder), changes = await changesOf(id);
            const expectedOrAny = (await (await post(`${id}/file-uses`, {paths: [CUBE]})).json()).dataFiles;
            const answer = await post(`${id}/rename`, {moves, updates: {expectedOrAny}});
            const version = await projectFileVersionOf(`{"mesh": "${BOX}"}`);
            expect([answer.status, await answer.json()]).toEqual([HTTP_OK, {updated: SCENES.map(scene => ({path: scene, version, alreadyNamed: []}))}]);
            expect([textOf(BOX), fs.existsSync(path.join(folder, CUBE)), ...SCENES.map(textOf)]).toEqual(["cube", false, `{"mesh": "${BOX}"}`, `{"mesh": "${BOX}"}`]);
            const announced = await changes.nextEvent();
            expect([[CUBE, BOX, ...SCENES].filter(name => !announced.paths.includes(name)), announced.moves]).toEqual([[], moves]);
            fs.writeFileSync(path.join(folder, BOX), "changed");
            expect(await changes.nextEvent()).toEqual({paths: [BOX]});
        }, WATCHING_TEST_TIMEOUT_MS);

        test("writes and moves nothing when a file changed after the search, and names it", async () => {
            writeCubeAndScenes();
            const {id} = await opened(folder);
            const expectedOrAny = (await (await post(`${id}/file-uses`, {paths: [CUBE]})).json()).dataFiles;
            fs.writeFileSync(path.join(folder, SCENES[1]), `{"mesh": "${CUBE}", "new": 1}`);
            const answer = await post(`${id}/rename`, {moves, updates: {expectedOrAny}});
            expect([answer.status, (await answer.json()).error]).toEqual([HTTP_CONFLICT, `${SCENES[1]} changed in the meantime; nothing was renamed or moved`]);
            expect([textOf(CUBE), fs.existsSync(path.join(folder, BOX)), textOf(SCENES[0])]).toEqual(["cube", false, `{"mesh": "${CUBE}"}`]);
        });

        test("refuses names that are taken, missing or given twice, and a folder moved into itself, before anything is written", async () => {
            writeCubeAndScenes();
            const {id} = await opened(folder), updates = {};
            const refused = [
                [{from: CUBE, to: SCENES[0]}],
                [{from: "models/gone.obj", to: BOX}],
                [{from: CUBE, to: BOX}, {from: SCENES[1], to: BOX}],
                [{from: "models", to: "models/inner"}],
                [],
            ];
            const answers = [];
            for (const each of refused) answers.push((await post(`${id}/rename`, {moves: each, updates})).status);
            expect(answers).toEqual([HTTP_CONFLICT, HTTP_NOT_FOUND, HTTP_BAD_REQUEST, HTTP_BAD_REQUEST, HTTP_BAD_REQUEST]);
            expect([textOf(CUBE), ...SCENES.map(textOf)]).toEqual(["cube", ...SCENES.map(() => `{"mesh": "${CUBE}"}`)]);
        });
    });

    test("file reads carry a content version; a write or delete with a stale If-Match answers 409 with the current version", async () => {
        const {id} = await opened(folder);
        const route = `${id}/file/scenes/main.scene.json`;
        const written = await request(route, {method: "PUT", body: "first"});
        const firstVersion = await projectFileVersionOf("first");
        expect(written.headers.get(ETAG_HEADER)).toBe(entityTagOf(firstVersion));
        expect((await request(route)).headers.get(ETAG_HEADER)).toBe(entityTagOf(firstVersion));

        expect((await request(route, {method: "PUT", body: "second", headers: {[IF_MATCH_HEADER]: entityTagOf(firstVersion)}})).status).toBe(HTTP_OK);
        const stale = await request(route, {method: "PUT", body: "third", headers: {[IF_MATCH_HEADER]: entityTagOf(firstVersion)}});
        expect(stale.status).toBe(HTTP_CONFLICT);
        expect((await stale.json() as ProjectFileConflictBody).currentVersion).toBe(await projectFileVersionOf("second"));
        expect(fs.readFileSync(path.join(folder, "scenes", "main.scene.json"), "utf8")).toBe("second");

        const staleDelete = await request(route, {method: "DELETE", headers: {[IF_MATCH_HEADER]: entityTagOf(firstVersion)}});
        expect(staleDelete.status).toBe(HTTP_CONFLICT);
        expect(fs.existsSync(path.join(folder, "scenes", "main.scene.json"))).toBe(true);
        expect((await request(route, {method: "DELETE", headers: {[IF_MATCH_HEADER]: entityTagOf(await projectFileVersionOf("second"))}})).status).toBe(HTTP_OK);

        const missing = await request(route, {method: "PUT", body: "late", headers: {[IF_MATCH_HEADER]: entityTagOf(firstVersion)}});
        expect(missing.status).toBe(HTTP_CONFLICT);
        expect((await missing.json() as ProjectFileConflictBody).currentVersion).toBe(null);
        expect((await request(route, {method: "PUT", body: "unconditional"})).status).toBe(HTTP_OK);
    });

    test("paths that leave the folder are refused", async () => {
        const {id} = await opened(folder);
        for (const route of [`${id}/file/..%2Fescape.txt`, `${id}/file/..%5Cescape.txt`, `${id}/file/C%3A%2Fescape.txt`, `${id}/file/%2Fescape.txt`]) {
            expect((await request(route, {method: "PUT", body: "x"})).status).toBe(HTTP_BAD_REQUEST);
        }
        expect((await request(`${id}/file/a/%2E%2E/%2E%2E/escape.txt`, {method: "PUT", body: "x"})).ok).toBe(false);
        expect((await post(`${id}/rename`, {moves: [{from: "a.txt", to: "../b.txt"}]})).status).toBe(HTTP_BAD_REQUEST);
        expect(fs.existsSync(path.join(folder, "..", "escape.txt"))).toBe(false);
    });

    test("open-external hands the launcher the absolute path of a file inside the folder only", async () => {
        const {id} = await opened(folder);
        await request(`${id}/file/src/game.ts`, {method: "PUT", body: "export {};"});
        expect((await post(`${id}/open-external`, {path: "src/game.ts"})).status).toBe(HTTP_OK);
        expect(openedExternally).toEqual([path.join(fs.realpathSync(folder), "src", "game.ts")]);
        for (const escaping of ["../escape.ts", "..\\escape.ts", "src/../../escape.ts", "C:/Windows/notepad.exe", "/etc/passwd"]) {
            expect((await post(`${id}/open-external`, {path: escaping})).status).toBe(HTTP_BAD_REQUEST);
        }
        expect((await post(`${id}/open-external`, {path: "src/missing.ts"})).status).toBe(HTTP_NOT_FOUND);
        expect((await post(`${id}/open-external`, {path: "src"})).status).toBe(HTTP_NOT_FOUND);
        expect((await post(`${id}/open-external`, {})).status).toBe(HTTP_BAD_REQUEST);
        expect((await request(`${id}/open-external`)).status).toBe(HTTP_METHOD_NOT_ALLOWED);
        expect((await post(`${id}/open-external`, {path: "src/game.ts"}, {Origin: "http://evil.example"})).status).toBe(HTTP_FORBIDDEN);
        expect(openedExternally.length).toBe(1);
        expect((await (await request("capabilities")).json()).openExternally).toBe(true);
    });

    test("show-in-folder is a capability only a host with a file manager hook has", async () => {
        expect((await (await request("capabilities")).json()).showInFolder).toBe(false);
        const {id} = await opened(folder);
        expect((await post(`${id}/show-in-folder`, {path: ""})).status).toBe(HTTP_NOT_FOUND);
        server.close();
        const shown: string[] = [];
        server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false, allowedHostnames: ["localhost"], showInFolder: async absolutePath => {
            shown.push(absolutePath);
        }});
        expect((await (await request("capabilities")).json()).showInFolder).toBe(true);
        const reopened = await opened(folder);
        await request(`${reopened.id}/file/art/a.png`, {method: "PUT", body: "png"});
        expect((await post(`${reopened.id}/show-in-folder`, {path: "art/a.png"})).status).toBe(HTTP_OK);
        expect((await post(`${reopened.id}/show-in-folder`, {path: "art"})).status).toBe(HTTP_OK);
        expect((await post(`${reopened.id}/show-in-folder`, {path: ""})).status).toBe(HTTP_OK);
        expect((await post(`${reopened.id}/show-in-folder`, {path: "art/missing.png"})).status).toBe(HTTP_NOT_FOUND);
        expect((await post(`${reopened.id}/show-in-folder`, {path: "../escape"})).status).toBe(HTTP_BAD_REQUEST);
        expect((await post(`${reopened.id}/show-in-folder`, {})).status).toBe(HTTP_BAD_REQUEST);
        const root = fs.realpathSync(folder);
        expect(shown.map(shownPath => fs.realpathSync(shownPath))).toEqual([path.join(root, "art", "a.png"), path.join(root, "art"), root]);
    });

    test("git's own folder is neither read nor written, by any route, spelling or link, as its settings can start programs", async () => {
        const gitFolder = path.join(folder, ".git"), configFile = path.join(gitFolder, "config"), original = "[core]\n";
        fs.mkdirSync(gitFolder);
        fs.writeFileSync(configFile, original);
        const {id} = await opened(folder);
        await request(`${id}/file/config`, {method: "PUT", body: "[core]\nfsmonitor = anything\n"});
        for (const file of [".git/config", ".GIT/config", ".git%20/config", ".git./config", "git~1/config", "art%2F..%2F.git%2Fconfig", ".git/hooks/post-checkout", "library/.git/config"]) {
            expect([file, (await request(`${id}/file/${file}`, {method: "PUT", body: "x"})).ok]).toEqual([file, false]);
        }
        expect((await request(`${id}/file/.git/config`)).status).toBe(HTTP_FORBIDDEN);
        expect((await request(`${id}/file/.git/config`, {method: "DELETE"})).status).toBe(HTTP_FORBIDDEN);
        expect((await post(`${id}/mkdir`, {path: "library/.git"})).status).toBe(HTTP_FORBIDDEN);
        expect((await post(`${id}/rename`, {moves: [{from: "config", to: ".git/config.worktree"}]})).status).toBe(HTTP_FORBIDDEN);
        fs.symlinkSync(gitFolder, path.join(folder, "notes"), DIRECTORY_LINK_TYPE);
        expect((await request(`${id}/file/notes/config`, {method: "PUT", body: "x"})).status).toBe(HTTP_FORBIDDEN);
        expect([fs.readFileSync(configFile, "utf8"), fs.readdirSync(gitFolder), fs.existsSync(path.join(folder, "library"))]).toEqual([original, ["config"], false]);
        expect((await request(`${id}/file/.gitignore`, {method: "PUT", body: "dist\n"})).status).toBe(HTTP_OK);
    });

    test("the .git file of a worktree or a submodule stays as it is, since it names the folder git takes its settings from", async () => {
        const names = ["", "library/"].map(at => `${at}.git`), original = "gitdir: ../.git/worktrees/game\n";
        fs.mkdirSync(path.join(folder, "library"));
        for (const name of names) fs.writeFileSync(path.join(folder, name), original);
        const {id} = await opened(folder);
        await request(`${id}/file/mine`, {method: "PUT", body: "gitdir: hooked\n"});
        for (const name of names) {
            const answers = [
                await request(`${id}/file/${name}`, {method: "PUT", body: "gitdir: hooked\n"}), await request(`${id}/file/${name}`), await request(`${id}/file/${name}`, {method: "DELETE"}),
                await post(`${id}/rename`, {moves: [{from: name, to: "taken"}]}), await post(`${id}/open-external`, {path: name}),
            ];
            expect([name, answers.map(({status}) => status), fs.readFileSync(path.join(folder, name), "utf8")]).toEqual([name, answers.map(() => HTTP_FORBIDDEN), original]);
        }
    });

    test("no file or folder becomes git's by a move", async () => {
        const {id} = await opened(folder);
        for (const file of ["prepared/config", "prepared/hooks/pre-commit", "library/a.txt"]) await request(`${id}/file/${file}`, {method: "PUT", body: "x"});
        for (const to of [".git", ".GIT", ".git ", "library/.git", ".git/modules/library"]) expect([to, (await post(`${id}/rename`, {moves: [{from: "prepared", to}]})).status]).toEqual([to, HTTP_FORBIDDEN]);
        expect((await post(`${id}/rename`, {moves: [{from: "prepared/config", to: "library/.git"}]})).status).toBe(HTTP_FORBIDDEN);
        expect((await post(`${id}/rename`, {moves: [{from: "library", to: "books"}, {from: "prepared", to: "books/.git"}]})).status).toBe(HTTP_FORBIDDEN);
        expect(fs.readdirSync(folder).sort()).toEqual(["library", "prepared"]);
    });

    test("nothing is written into git's folder through a link, not even one whose target does not exist yet", async () => {
        const gitFolder = path.join(folder, ".git"), original = "[core]\n";
        fs.mkdirSync(path.join(gitFolder, "hooks"), {recursive: true});
        fs.writeFileSync(path.join(gitFolder, "config"), original);
        fs.symlinkSync(path.join(gitFolder, "hooks"), path.join(folder, "scripts"), DIRECTORY_LINK_TYPE);
        fs.symlinkSync(path.join(gitFolder, "config"), path.join(folder, "settings.txt"));
        fs.symlinkSync(path.join(gitFolder, "hooks", "pre-commit"), path.join(folder, "later.txt"));
        const {id} = await opened(folder);
        await request(`${id}/file/mine`, {method: "PUT", body: "x"});
        for (const file of ["scripts/pre-commit", "scripts/deep/pre-commit", "settings.txt"]) expect([file, (await request(`${id}/file/${file}`, {method: "PUT", body: "x"})).status]).toEqual([file, HTTP_FORBIDDEN]);
        expect((await request(`${id}/file/settings.txt`)).status).toBe(HTTP_FORBIDDEN);
        expect((await post(`${id}/mkdir`, {path: "scripts/deep"})).status).toBe(HTTP_FORBIDDEN);
        expect((await post(`${id}/rename`, {moves: [{from: "mine", to: "scripts/pre-commit"}]})).status).toBe(HTTP_FORBIDDEN);
        await request(`${id}/file/later.txt`, {method: "PUT", body: "x"});
        await post(`${id}/mkdir`, {path: "later.txt/deep"});
        expect([fs.readdirSync(gitFolder).sort(), fs.readdirSync(path.join(gitFolder, "hooks")), fs.readFileSync(path.join(gitFolder, "config"), "utf8")]).toEqual([["config", "hooks"], [], original]);
    });

    test("a link pointing outside the folder is not followed", async () => {
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-outside-"));
        try {
            try {
                fs.symlinkSync(outside, path.join(folder, "link"), "junction");
            } catch {
                return;
            }
            const {id} = await opened(folder);
            expect((await request(`${id}/file/link/secret.txt`, {method: "PUT", body: "x"})).status).toBe(HTTP_FORBIDDEN);
            expect(fs.existsSync(path.join(outside, "secret.txt"))).toBe(false);
            const listing = await (await request(`${id}/files`)).json() as {path: string}[];
            expect(listing.some(entry => entry.path.startsWith("link"))).toBe(false);
        } finally {
            fs.rmSync(outside, {recursive: true, force: true});
        }
    });

    test("each save reports the saved file alone, and a save another editor has not finished stays out of the listing", async () => {
        const saved = [PROJECT_MANIFEST_FILE, STARTER_SCENE_FILE];
        fs.mkdirSync(path.dirname(path.join(folder, STARTER_SCENE_FILE)));
        for (const file of saved) fs.writeFileSync(path.join(folder, file), "{}");
        const {id} = await opened(folder);
        const changes = await changesOf(id);
        const listedPaths = async () => (await (await request(`${id}/files`)).json() as {path: string}[]).map(entry => entry.path).sort();
        const listedBefore = await listedPaths();
        expect([...saved, path.dirname(STARTER_SCENE_FILE)].filter(file => !listedBefore.includes(file))).toEqual([]);
        fs.writeFileSync(path.join(folder, UNFINISHED_SAVE), "{");
        for (const file of saved) {
            await request(`${id}/file/${file}`, {method: "PUT", body: SAVED_TEXT});
            expect(await changes.next()).toEqual([file]);
        }
        expect(await listedPaths()).toEqual(listedBefore);
    }, WATCHING_TEST_TIMEOUT_MS);

    test("requests from another origin or host are refused", async () => {
        const {id} = await opened(folder);
        expect((await post(`${id}/mkdir`, {path: "x"}, {Origin: "http://evil.example"})).status).toBe(HTTP_FORBIDDEN);
        expect((await post(`${id}/mkdir`, {path: "x"}, {Origin: ORIGIN})).status).toBe(HTTP_OK);
        const rebound = await server.handle(new Request("http://attacker.example:8080/__project/capabilities"));
        expect(rebound.status).toBe(HTTP_FORBIDDEN);
    });

    test("unknown ids, routes and methods are errors with a reason", async () => {
        expect((await request("nope/files")).status).toBe(HTTP_NOT_FOUND);
        const {id} = await opened(folder);
        expect((await request(`${id}/files`, {method: "DELETE"})).status).toBe(HTTP_METHOD_NOT_ALLOWED);
        expect((await request(`${id}/worker.js`)).status).toBe(HTTP_NOT_FOUND);
        const extensions = await request(`${id}/editor-extensions.js`);
        expect(extensions.status).toBe(HTTP_NOT_FOUND);
        expect((await extensions.json()).error).toBe(`this project has no editor extensions bundle: name a module in "editorExtensions" in ${PROJECT_MANIFEST_FILE} and build it`);
        expect((await request(`${id}/editor-extensions.js`, {method: "POST"})).status).toBe(HTTP_METHOD_NOT_ALLOWED);
        for (const route of ["blueprint-report", "generate", "target-report", "package", "latest-build"]) {
            const method = route === "latest-build" ? "POST" : "GET";
            expect([route, (await request(`${id}/${route}`, {method})).status]).toEqual([route, HTTP_METHOD_NOT_ALLOWED]);
        }
    });

    test("an unexpected failure answers with the server's stack, a refused request without one", async () => {
        const {id} = await opened(folder);
        fs.mkdirSync(path.join(folder, "taken"));
        const unexpected = await request(`${id}/file/taken`, {method: "PUT", body: "x"});
        expect(unexpected.status).toBe(HTTP_INTERNAL_ERROR);
        const body = await unexpected.json() as {error: unknown, stack: unknown};
        expect(typeof body.error).toBe("string");
        expect(typeof body.stack === "string" && body.stack.includes(SERVER_SOURCE)).toBe(true);
        const refused = await (await request("nope/files")).json() as {error: unknown, stack?: unknown};
        expect(refused.stack).toBeUndefined();
    });

    test("building, generating, reporting and packaging say why they cannot run where building is unavailable", async () => {
        const {id} = await opened(folder);
        const reported = await post(`${id}/blueprint-report`, {path: BLUEPRINT_PATH, text: BLUEPRINT_TEXT});
        expect([reported.status, await reported.json()]).toEqual([HTTP_SERVICE_UNAVAILABLE, {error: UNAVAILABLE_REASON}]);
        expect(await buildProject(id)).toEqual({errors: [UNAVAILABLE_REASON]});
        expect(await generateProject(id)).toEqual({ok: false, errors: [UNAVAILABLE_REASON]});
        expect(await targetReport(id, "web")).toEqual({report: {ok: false, target: "web", bundles: [], errors: [UNAVAILABLE_REASON]}, output: []});
        expect(await packaged(id)).toEqual({ok: false, output: [UNAVAILABLE_REASON]});
    });

    test("editor settings read as nothing until saved, then live in .jsengine/editor.json beside the keys they do not own", async () => {
        const {id} = await opened(folder);
        const route = `${id}/editor-settings`;
        const settingsFile = path.join(folder, EDITOR_SETTINGS_FILE);
        expect(await (await request(route)).json()).toEqual({});
        const saved = await patch(route, {gameTarget: TERMINAL});
        expect(saved.status).toBe(HTTP_OK);
        expect(await saved.json()).toEqual({gameTarget: TERMINAL});
        expect(JSON.parse(fs.readFileSync(settingsFile, "utf8"))).toEqual({gameTarget: TERMINAL});
        fs.writeFileSync(settingsFile, JSON.stringify({panels: {bottom: 200}, gameTarget: TERMINAL}));
        expect((await patch(route, {gameTarget: WINDOW_GPU})).status).toBe(HTTP_OK);
        expect(JSON.parse(fs.readFileSync(settingsFile, "utf8"))).toEqual({panels: {bottom: 200}, gameTarget: WINDOW_GPU});
        expect(await (await request(route)).json()).toEqual({gameTarget: WINDOW_GPU});
    });

    test("editor settings refuse targets the editor does not simulate, unknown settings and other methods; a broken file reads as nothing", async () => {
        const {id} = await opened(folder);
        const route = `${id}/editor-settings`;
        const unsupported = await patch(route, {gameTarget: {target: "window", backend: "cells"}});
        expect(unsupported.status).toBe(HTTP_BAD_REQUEST);
        expect((await unsupported.json()).error.includes("terminal cells")).toBe(true);
        expect((await patch(route, {theme: "dark"})).status).toBe(HTTP_BAD_REQUEST);
        const tooDeep = await patch(route, {gameTarget: JSON.parse("[".repeat(MAX_JSON_NESTING) + "]".repeat(MAX_JSON_NESTING))});
        expect([tooDeep.status, await tooDeep.json()]).toEqual([HTTP_BAD_REQUEST, {error: "the request body must be JSON"}]);
        expect((await post(route, {gameTarget: TERMINAL})).status).toBe(HTTP_METHOD_NOT_ALLOWED);
        expect(fs.existsSync(path.join(folder, EDITOR_SETTINGS_FILE))).toBe(false);
        fs.mkdirSync(path.dirname(path.join(folder, EDITOR_SETTINGS_FILE)), {recursive: true});
        fs.writeFileSync(path.join(folder, EDITOR_SETTINGS_FILE), "{not json");
        expect(await (await request(route)).json()).toEqual({});
        fs.writeFileSync(path.join(folder, EDITOR_SETTINGS_FILE), JSON.stringify({gameTarget: {target: "terminal", backend: "gpu"}}));
        expect(await (await request(route)).json()).toEqual({});
    });

    test("editor settings keep the network play settings beside the target and refuse ones out of range", async () => {
        const {id} = await opened(folder);
        const route = `${id}/editor-settings`;
        const settingsFile = path.join(folder, EDITOR_SETTINGS_FILE);
        expect((await patch(route, {gameTarget: TERMINAL})).status).toBe(HTTP_OK);
        const saved = await patch(route, {network: TWO_CLIENTS_ON_A_SLOW_LINK});
        expect(saved.status).toBe(HTTP_OK);
        expect(await saved.json()).toEqual({gameTarget: TERMINAL, network: TWO_CLIENTS_ON_A_SLOW_LINK});
        expect(JSON.parse(fs.readFileSync(settingsFile, "utf8"))).toEqual({gameTarget: TERMINAL, network: TWO_CLIENTS_ON_A_SLOW_LINK});
        const tooMany = await patch(route, {network: {...TWO_CLIENTS_ON_A_SLOW_LINK, clientCount: TOO_MANY_PLAY_CLIENTS}});
        expect(tooMany.status).toBe(HTTP_BAD_REQUEST);
        expect((await tooMany.json()).error.includes("clientCount")).toBe(true);
        expect((await patch(route, {network: {...TWO_CLIENTS_ON_A_SLOW_LINK, lossFraction: LOSS_ABOVE_ONE}})).status).toBe(HTTP_BAD_REQUEST);
        expect(await (await request(route)).json()).toEqual({gameTarget: TERMINAL, network: TWO_CLIENTS_ON_A_SLOW_LINK});
    });

    test("editor settings saved at the same moment are all kept", async () => {
        const {id} = await opened(folder);
        const route = `${id}/editor-settings`;
        for (let round = 0; round < SIMULTANEOUS_SAVE_ROUNDS; round++) {
            fs.rmSync(path.join(folder, EDITOR_SETTINGS_FILE), {force: true});
            const saved = await Promise.all([patch(route, {gameTarget: TERMINAL}), patch(route, {network: TWO_CLIENTS_ON_A_SLOW_LINK})]);
            expect(saved.map(response => response.status)).toEqual([HTTP_OK, HTTP_OK]);
            expect(await (await request(route)).json()).toEqual({gameTarget: TERMINAL, network: TWO_CLIENTS_ON_A_SLOW_LINK});
        }
    });

    test("opening a project removes the save a crash left behind long ago", async () => {
        const abandoned = path.join(folder, UNFINISHED_SAVE);
        fs.writeFileSync(abandoned, "{");
        await opened(folder);
        expect(fs.existsSync(abandoned)).toBe(true);
        fs.utimesSync(abandoned, LONG_AGO, LONG_AGO);
        await opened(folder);
        expect(fs.existsSync(abandoned)).toBe(false);
    });

    test("browse lists folders and drive or root shortcuts", async () => {
        fs.mkdirSync(path.join(folder, "child"));
        fs.mkdirSync(path.join(folder, ".hidden"));
        const browsed = await (await request(`browse?path=${encodeURIComponent(folder)}`)).json();
        expect(browsed.directories.map((directory: {name: string}) => directory.name)).toEqual(["child"]);
        expect(browsed.parent).toBe(path.dirname(folder));
        expect(browsed.roots.length).toBeGreaterThan(1);
    });
});

describe("project server target builds", () => {
    test("a target report runs jsengine build with --project for every target, and splits the report from the other output", async () => {
        const runs = serverWithToolchain(async args => {
            const target = requestedTargetOf(args);
            const report = target === "terminal" ? DOM_PROBLEM_REPORT : passingReport(target);
            return {stdout: `warning: ${target} note\n${JSON.stringify(report)}\n`, stderr: "bundled\r\n", exitCode: report.ok ? EXIT_SUCCESS : EXIT_FAILURE};
        });
        const {id, path: projectFolder} = await opened(folder);
        expect(await targetReport(id, "terminal")).toEqual({report: DOM_PROBLEM_REPORT, output: ["warning: terminal note", "bundled"]});
        expect(await targetReport(id, "web")).toEqual({report: passingReport("web"), output: ["warning: web note", "bundled"]});
        expect(runs).toEqual([
            ["build", "--target", "terminal", "--report", "json", "--project", projectFolder],
            ["build", "--target", "web", "--report", "json", "--project", projectFolder],
        ]);
    });

    test("a run that prints no report becomes a failed report carrying what the CLI said", async () => {
        serverWithToolchain(async () => ({stdout: "regenerate generated/\n", stderr: "jsengine: game has no jsengine.project.json; point --project at a folder that holds one\n", exitCode: EXIT_USAGE}));
        const {id} = await opened(folder);
        expect(await targetReport(id, "window")).toEqual({
            report: {ok: false, target: "window", bundles: [], errors: [`jsengine build --target window exited with ${EXIT_USAGE}:`, "jsengine: game has no jsengine.project.json; point --project at a folder that holds one"]},
            output: ["regenerate generated/"],
        });
        serverWithToolchain(async () => ({stdout: "", stderr: "", exitCode: EXIT_FAILURE}));
        const reopened = await opened(folder);
        expect((await targetReport(reopened.id, "web")).report.errors).toEqual([`jsengine build --target web exited with ${EXIT_FAILURE} and no report`]);
        serverWithToolchain(async () => {
            throw new Error("spawn failed");
        });
        const failedSpawn = await opened(folder);
        expect((await targetReport(failedSpawn.id, "web")).report.errors).toEqual([`Could not run ${BUN_STUB}: spawn failed`]);
    });

    test("a report for another target than the one asked for is not trusted", async () => {
        serverWithToolchain(async () => ({stdout: JSON.stringify(passingReport("web")), stderr: "", exitCode: EXIT_SUCCESS}));
        const {id} = await opened(folder);
        expect((await targetReport(id, "window")).report.ok).toBe(false);
    });

    test("target reports take a known target", async () => {
        const runs = serverWithToolchain(async () => ({stdout: "", stderr: "", exitCode: EXIT_SUCCESS}));
        const {id} = await opened(folder);
        const unknown = await post(`${id}/target-report`, {target: "editor"});
        expect(unknown.status).toBe(HTTP_BAD_REQUEST);
        expect((await unknown.json()).error).toBe(`"target" must be one of web, window, terminal`);
        expect((await post(`${id}/target-report`, {})).status).toBe(HTTP_BAD_REQUEST);
        expect(runs).toEqual([]);
    });

    test("package runs jsengine package for the window target and passes its output and exit status back", async () => {
        let exitCode = EXIT_SUCCESS;
        const runs = serverWithToolchain(async () => ({stdout: "packaged release/swarm\n", stderr: "", exitCode}));
        const {id, path: projectFolder} = await opened(folder);
        expect(await packaged(id)).toEqual({ok: true, output: ["packaged release/swarm"]});
        exitCode = EXIT_USAGE;
        expect(await packaged(id)).toEqual({ok: false, output: ["packaged release/swarm"]});
        expect(runs).toEqual([
            ["package", "--target", "window", "--project", projectFolder],
            ["package", "--target", "window", "--project", projectFolder],
        ]);
    });

    test("target builds and packaging run one at a time across the server", async () => {
        const pending: (() => void)[] = [];
        const runs = serverWithToolchain(args => new Promise(resolveRun => {
            pending.push(() => resolveRun({stdout: JSON.stringify(passingReport(requestedTargetOf(args))), stderr: "", exitCode: EXIT_SUCCESS}));
        }));
        const {id} = await opened(folder);
        const both = Promise.all([targetReport(id, "web"), packaged(id)]);
        await nextTask();
        expect(runs.length).toBe(1);
        pending[0]();
        await nextTask();
        expect(runs.length).toBe(2);
        pending[1]();
        const [web, packaging] = await both;
        expect(web.report.ok).toBe(true);
        expect(packaging.ok).toBe(true);
    });
});

describe("project server toolchain server", () => {
    test("builds and generates go to one toolchain server, started on the first of them and stopped when the server closes", async () => {
        const bundle = writeBundle();
        const started = serverWithToolchainServer((request, fake) => replyTo(request, fake, request.op === "build-editor" ? builtReport(bundle) : GENERATED));
        const project = await createProject("Warm");
        expect(started.length).toBe(0);
        const result = await buildProject(project.id, {gameTarget: WINDOW_GPU});
        expect("workerUrl" in result && result.gameTarget).toEqual(WINDOW_GPU);
        expect(await generateProject(project.id)).toEqual(GENERATED);
        expect(started.length).toBe(1);
        expect(started[0].requests).toEqual([
            {id: 1, op: "build-editor", project: project.path, simulate: "window", backend: "gpu"},
            {id: 2, op: "generate", project: project.path},
        ]);
        expect(started[0].killed).toBe(false);
        server.close();
        expect(started[0].killed).toBe(true);
    });

    test("latest-build answers the last successful build, and nothing before the first", async () => {
        const bundle = writeBundle();
        serverWithToolchainServer((request, fake) => replyTo(request, fake, builtReport(bundle)));
        const project = await createProject("Latest");
        const before = await request(`${project.id}/latest-build`);
        expect(before.status).toBe(HTTP_NOT_FOUND);
        const built = await buildProject(project.id, {gameTarget: WINDOW_GPU});
        expect(await (await request(`${project.id}/latest-build`)).json()).toEqual(built);
    });

    test("a server started again with the same key knows the project and the same game code by the same addresses, and changed game code by another", async () => {
        const bundle = writeBundle();
        const answer: ToolchainServerAnswer = (request, fake) => replyTo(request, fake, builtReport(bundle));
        serverWithToolchainServer(answer);
        const project = await createProject("Lasting");
        const built = await buildProject(project.id, {gameTarget: WINDOW_GPU});
        server.close();
        serverWithToolchainServer(answer);
        expect((await opened(project.path)).id).toBe(project.id);
        expect(await buildProject(project.id, {gameTarget: WINDOW_GPU})).toEqual(built);
        fs.writeFileSync(bundle, "export const changed = true;");
        const changed = await buildProject(project.id, {gameTarget: WINDOW_GPU});
        expect("workerUrl" in changed && "workerUrl" in built && changed.workerUrl !== built.workerUrl).toBe(true);
    });

    test("a build one editor asked for reaches the others when it gave other game code", async () => {
        const bundle = writeBundle();
        serverWithToolchainServer((request, fake) => replyTo(request, fake, builtReport(bundle)));
        const project = await createProject("Told");
        const events = new ServerEventStream(projectApiUrl(`${project.id}/events`), {fetch: (url, init) => request(url.slice(PROJECT_API_PREFIX.length), init as RequestInit)});
        const told: unknown[] = [];
        let connected = false;
        events.onConnection(connection => void (connected = connection.kind === "open"));
        events.on(PROJECT_EVENT_REBUILT, data => told.push(data));
        expect(await becomesTrue(() => connected, SOURCE_CHANGE_NOTICE_MS)).toBe(true);
        const first = await buildProject(project.id), same = await buildProject(project.id);
        fs.writeFileSync(bundle, "export const changed = true;");
        const changed = await buildProject(project.id);
        expect(await becomesTrue(() => told.length === 2, SOURCE_CHANGE_NOTICE_MS)).toBe(true);
        expect([same, told]).toEqual([first, [first, changed]]);
        events.close();
    });

    test("a toolchain server that dies or cannot start fails the request with the reason and what it printed", async () => {
        serverWithToolchainServer((_request, fake) => {
            fake.events.stderr("bun crashed\n");
            fake.events.ended(TOOLCHAIN_SERVER_EXITED);
        });
        const project = await createProject("Crashing");
        const reason = `Could not run ${BUN_STUB}: ${TOOLCHAIN_SERVER_EXITED}: bun crashed`;
        expect(await buildProject(project.id)).toEqual({errors: [reason]});
        expect(await generateProject(project.id)).toEqual({ok: false, errors: [reason]});
    });

    test("a code change under the checkout's src/ stops the toolchain server, so the next build loads the changed code", async () => {
        const bundle = writeBundle();
        const started = serverWithToolchainServer((request, fake) => replyTo(request, fake, builtReport(bundle)));
        const project = await createProject("Restarting");
        expect("workerUrl" in await buildProject(project.id)).toBe(true);
        expect(started[0].killed).toBe(false);
        const changedFile = path.join(checkout, ENGINE_WORKSPACE, "changed.ts");
        expect(await rewrittenUntil(changedFile, "export {};", () => started[0].killed, SOURCE_CHANGE_NOTICE_MS)).toBe(true);
        expect("workerUrl" in await buildProject(project.id)).toBe(true);
        expect(started.length).toBe(2);
    });

    describe("saving a data document", () => {
        const SYSTEMS_FILE = "generated/systems.ts";
        const SYSTEMS_WITHOUT_PHYSICS = "export const SYSTEMS = [];\n";
        const SYSTEMS_WITH_PHYSICS = "export const SYSTEMS = [...PHYSICS_SYSTEMS];\n";
        const SCENE_WITH_COLLIDER = JSON.stringify({entities: [{components: {BoxCollider: {}}}]});
        const SCENE_WITHOUT_COLLIDER = JSON.stringify({entities: [{components: {LocalPosition: {}}}]});
        const SAVE_NOTICE_MS = 5_000;
        const SETTLE_AFTER_GENERATE_MS = 1_000;

        function opsOf(fake: FakeToolchainServer): string[] {
            return fake.requests.map(each => each.op);
        }

        function writeSystems(text: string): void {
            fs.mkdirSync(path.join(folder, path.dirname(SYSTEMS_FILE)), {recursive: true});
            fs.writeFileSync(path.join(folder, SYSTEMS_FILE), text);
        }

        function serverRegeneratingTo(systemsText: string, bundle: string): FakeToolchainServer[] {
            return serverWithToolchainServer((request, fake) => {
                if (request.op === "build-editor") {
                    replyTo(request, fake, {...builtReport(bundle) as object, generatedFiles: [SYSTEMS_FILE]});
                    return;
                }
                const changed = fs.readFileSync(path.join(folder, SYSTEMS_FILE), "utf8") !== systemsText;
                if (changed) writeSystems(systemsText);
                replyTo(request, fake, {ok: true, written: changed ? [SYSTEMS_FILE] : [], unchanged: changed ? [] : [SYSTEMS_FILE], warnings: []});
            });
        }

        async function watchAndBuild(name: string): Promise<void> {
            const project = await createProject(name);
            writeSystems(SYSTEMS_WITHOUT_PHYSICS);
            await changesOf(project.id);
            expect("workerUrl" in await buildProject(project.id)).toBe(true);
        }

        test("regenerates, and a changed generated file rebuilds the game", async () => {
            const started = serverRegeneratingTo(SYSTEMS_WITH_PHYSICS, writeBundle());
            await watchAndBuild("Collider");
            fs.writeFileSync(path.join(folder, STARTER_SCENE_FILE), SCENE_WITH_COLLIDER);

            expect(await becomesTrue(() => opsOf(started[0]).length === 3, SAVE_NOTICE_MS)).toBe(true);
            expect(opsOf(started[0])).toEqual(["build-editor", "generate", "build-editor"]);
        }, WATCHING_TEST_TIMEOUT_MS);

        test("regenerates, and generated files that stay the same rebuild nothing", async () => {
            const started = serverRegeneratingTo(SYSTEMS_WITHOUT_PHYSICS, writeBundle());
            await watchAndBuild("Plain");
            fs.writeFileSync(path.join(folder, STARTER_SCENE_FILE), SCENE_WITHOUT_COLLIDER);

            expect(await becomesTrue(() => opsOf(started[0]).includes("generate"), SAVE_NOTICE_MS)).toBe(true);
            await new Promise(resolveWait => setTimeout(resolveWait, SETTLE_AFTER_GENERATE_MS));
            expect(opsOf(started[0])).toEqual(["build-editor", "generate"]);
            expect(fs.readFileSync(path.join(folder, SYSTEMS_FILE), "utf8")).toBe(SYSTEMS_WITHOUT_PHYSICS);
        }, WATCHING_TEST_TIMEOUT_MS);
    });

    describe("saving a blueprint", () => {
        const BLUEPRINT_FILE = "blueprints/mover.blueprint.json";
        const BLUEPRINT_MODULE = "generated/blueprints/mover.ts";
        const SAVE_NOTICE_MS = 5_000;
        const SETTLE_AFTER_BUILD_MS = 1_000;

        test("rebuilds the game, and the module that build writes for it rebuilds nothing more", async () => {
            const bundle = writeBundle();
            let builds = 0;
            const started = serverWithToolchainServer((request, fake) => {
                builds++;
                fs.mkdirSync(path.join(folder, path.dirname(BLUEPRINT_MODULE)), {recursive: true});
                fs.writeFileSync(path.join(folder, BLUEPRINT_MODULE), `export const BUILD = ${builds};\n`);
                replyTo(request, fake, {...builtReport(bundle) as object, generatedFiles: [BLUEPRINT_MODULE]});
            });
            const project = await createProject("Blueprint");
            await changesOf(project.id);
            expect("workerUrl" in await buildProject(project.id)).toBe(true);
            fs.mkdirSync(path.join(folder, path.dirname(BLUEPRINT_FILE)), {recursive: true});
            fs.writeFileSync(path.join(folder, BLUEPRINT_FILE), "{}");

            expect(await becomesTrue(() => started[0].requests.length === 2, SAVE_NOTICE_MS)).toBe(true);
            await new Promise(resolveWait => setTimeout(resolveWait, SETTLE_AFTER_BUILD_MS));
            expect(started[0].requests.map(each => each.op)).toEqual(["build-editor", "build-editor"]);
        }, WATCHING_TEST_TIMEOUT_MS);

        test("that is renamed with every file that uses it rebuilds the game once", async () => {
            const USERS = 12;
            const bundle = writeBundle(), started = serverWithToolchainServer((request, fake) => replyTo(request, fake, request.op === "generate" ? {ok: true, written: [], unchanged: [], warnings: []} : builtReport(bundle)));
            const project = await createProject("Renamed"), users = Array.from({length: USERS}, (_, index) => `blueprints/user${index}.blueprint.json`);
            fs.mkdirSync(path.join(folder, path.dirname(BLUEPRINT_FILE)), {recursive: true});
            for (const [name, text] of [[BLUEPRINT_FILE, "{}"], ...users.map(user => [user, `{"calls": "${BLUEPRINT_FILE}"}`])]) fs.writeFileSync(path.join(folder, name), text);
            await changesOf(project.id);
            expect("workerUrl" in await buildProject(project.id)).toBe(true);
            await new Promise(resolveWait => setTimeout(resolveWait, SETTLE_AFTER_BUILD_MS));
            const before = started[0].requests.length;
            const answer = await post(`${project.id}/rename`, {moves: [{from: BLUEPRINT_FILE, to: "blueprints/walker.blueprint.json"}], updates: {}});
            expect((await answer.json()).updated.length).toBe(USERS);

            expect(await becomesTrue(() => started[0].requests.length > before, SAVE_NOTICE_MS)).toBe(true);
            await new Promise(resolveWait => setTimeout(resolveWait, SETTLE_AFTER_BUILD_MS));
            expect(started[0].requests.slice(before).map(each => each.op)).toEqual(["build-editor"]);
        }, WATCHING_TEST_TIMEOUT_MS);
    });

    test("blueprint-report sends the graph's project path, its unsaved text and the palette key the editor has to the toolchain server and answers its report", async () => {
        const {palette: _palette, ...unchanged} = BLUEPRINT_REPORT;
        const started = serverWithToolchainServer((request, fake) => replyTo(request, fake, "paletteKey" in request && request.paletteKey !== undefined ? unchanged : BLUEPRINT_REPORT));
        const project = await createProject("Graphs");
        const report = async (body: object): Promise<unknown> => await (await post(`${project.id}/blueprint-report`, body)).json();
        expect(await report({path: `./${BLUEPRINT_PATH}`, text: BLUEPRINT_TEXT})).toEqual(BLUEPRINT_REPORT);
        expect(await report({path: BLUEPRINT_PATH, text: BLUEPRINT_TEXT, paletteKey: BLUEPRINT_REPORT.paletteKey})).toEqual(unchanged);
        const sent = {op: "blueprint-report", project: project.path, path: BLUEPRINT_PATH, text: BLUEPRINT_TEXT};
        expect(started[0].requests).toEqual([{id: 1, ...sent}, {id: 2, ...sent, paletteKey: BLUEPRINT_REPORT.paletteKey}]);
        expect(fs.existsSync(path.join(folder, BLUEPRINT_PATH))).toBe(false);
    });

    test("blueprint-report refuses a body without path and text, and a path that is not a blueprint inside the project", async () => {
        const started = serverWithToolchainServer((request, fake) => replyTo(request, fake, BLUEPRINT_REPORT));
        const project = await createProject("Refusing");
        const refused: readonly unknown[] = [
            {path: BLUEPRINT_PATH},
            {text: BLUEPRINT_TEXT},
            {path: "../outside.blueprint.json", text: BLUEPRINT_TEXT},
            {path: "/abs/mover.blueprint.json", text: BLUEPRINT_TEXT},
            {path: "scenes/main.scene.json", text: BLUEPRINT_TEXT},
            {path: "", text: BLUEPRINT_TEXT},
            {path: BLUEPRINT_PATH, text: BLUEPRINT_TEXT, paletteKey: 7},
        ];
        for (const body of refused) expect([body, (await post(`${project.id}/blueprint-report`, body)).status]).toEqual([body, HTTP_BAD_REQUEST]);
        expect(started.length).toBe(0);
    });

    test("a reply that is not the report asked for fails the request", async () => {
        serverWithToolchainServer((request, fake) => replyTo(request, fake, {ok: true}));
        const project = await createProject("Garbled");
        expect(await buildProject(project.id)).toEqual({errors: ["jsengine toolchain-server answered without a build report"]});
        expect(await generateProject(project.id)).toEqual({ok: false, errors: ["jsengine toolchain-server answered without a generate report"]});
        const reported = await post(`${project.id}/blueprint-report`, {path: BLUEPRINT_PATH, text: BLUEPRINT_TEXT});
        expect([reported.status, (await reported.json()).error]).toEqual([HTTP_INTERNAL_ERROR, "jsengine toolchain-server answered without a blueprint report"]);
    });
});

describe("external editor command", () => {
    const file = "/project/src/game.ts";

    test("JSENGINE_EDITOR wins over VISUAL and EDITOR, and its quoted parts stay whole", () => {
        expect(externalOpenCommand(file, {JSENGINE_EDITOR: `"C:\\Program Files\\Editor\\editor.exe" --reuse-window`, VISUAL: "vim", EDITOR: "nano"}, "win32"))
            .toEqual({command: "C:\\Program Files\\Editor\\editor.exe", args: ["--reuse-window", file]});
        expect(externalOpenCommand(file, {VISUAL: "subl -w", EDITOR: "nano"}, "linux")).toEqual({command: "subl", args: ["-w", file]});
        expect(externalOpenCommand(file, {JSENGINE_EDITOR: "  ", EDITOR: "nano"}, "linux")).toEqual({command: "nano", args: [file]});
    });

    test("an editor that is missing or ends at once with an error is reported, and one that goes on or ends well is not", async () => {
        const outcomeOf = (command: string, ...args: readonly string[]): Promise<string> => startExternalEditor({command, args}).then(() => "opened", errorText);
        expect((await outcomeOf("no-such-editor", file)).includes("could not start no-such-editor")).toBe(true);
        expect((await outcomeOf(process.execPath, "-e", "process.exit(3)")).includes("exit code 3")).toBe(true);
        expect(await outcomeOf(process.execPath, "-e", "process.exit(0)")).toBe("opened");
    });

    test("without an editor variable the platform's default handler opens the file", () => {
        expect(externalOpenCommand(file, {}, "win32")).toEqual({command: "explorer.exe", args: [file]});
        expect(externalOpenCommand(file, {}, "darwin")).toEqual({command: "open", args: [file]});
        expect(externalOpenCommand(file, {}, "linux")).toEqual({command: "xdg-open", args: [file]});
    });
});

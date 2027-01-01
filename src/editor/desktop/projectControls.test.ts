import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CollabRole} from "../project/collabProtocol";
import {PROJECT_ALLOW_CONTROLS_ROUTE} from "../project/heldControls";
import type {AllowControlsResult, HeldControls} from "../project/heldControls";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import {EDITOR_EXTENSIONS_BUNDLE_FILE, HTTP_FORBIDDEN, HTTP_NOT_FOUND, PROJECT_LATEST_BUILD_ROUTE} from "../project/projectServerApi";
import type {BuiltProject, ProjectApiError} from "../project/projectServerApi";
import type {StreamingResponse} from "../project/serverEvents";
import {projectSessionRoute} from "../project/sessionRoutes";
import {OWNER_KEY_HEADER} from "../project/sharingApi";
import {StreamedSessionTransport} from "../project/streamedSessionTransport";
import {KeptOthersWrites} from "./othersWrites";
import {SOMEBODY, UNREADABLE_NOTE} from "./projectControls";
import {CONTROLS_HELD, createProjectServer, OWNER_ACCESS, OWNER_KEY_NEEDED, SHARED_OWNER_ROUTE, SharedBuilds, UNNAMED_VISITOR, WRITER_WITHOUT_KEY} from "./projectServer";
import type {ProjectAccess, ProjectServer} from "./projectServer";
import {SessionTestMember} from "./sessionTestMember";
import {parseToolchainRequest, toolchainReplyRecord} from "./toolchainServerProtocol";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const ORIGIN = "http://localhost:8080";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const HTTP_INTERNAL_ERROR = 500;
const CONTROLS = "editor/controls.ts";
const COLORS = "scripts/colors.ts";
const GAME = "scripts/game.ts";
const GENERATED_RESOURCES = "generated/resources.ts";
const TUNING = "data/tuning.asset.json";
const FIRST_BUNDLE = "first controls";
const SECOND_BUNDLE = "second controls";

let root = "";
let folder = "";
let notes = "";
let server: ProjectServer;
let id = "";
let inputs: readonly string[] | undefined;
let bundleText = FIRST_BUNDLE;

type Sent = {readonly status: number, readonly text: string};

function startedServer(): ProjectServer {
    return createProjectServer({
        repoRoot: root, bun: {path: "bun"}, browse: false, othersWrites: new KeptOthersWrites(notes),
        runToolchain: async () => ({stdout: "", stderr: "", exitCode: 0}),
        startToolchainServer: (_repoRoot, _bunPath, events) => ({
            write: text => {
                const parsed = parseToolchainRequest(text);
                if (parsed.ok) setTimeout(() => events.stdout(toolchainReplyRecord({id: parsed.request.id, report: buildReport()})), 0);
            },
            kill: () => undefined,
        }),
    });
}

function buildReport(): unknown {
    const worker = path.join(root, "worker.js"), controls = path.join(root, "controls.js");
    fs.writeFileSync(worker, "game");
    fs.writeFileSync(controls, bundleText);
    const editorExtensions = inputs === undefined ? {} : {editorExtensions: {bundlePath: controls, inputs: inputs.map(input => path.join(folder, input))}};
    return {ok: true, bundlePath: worker, inputs: [], warnings: [], generatedFiles: [GENERATED_RESOURCES], ...editorExtensions};
}

function visitorAccess(visitorId: string = "visitor-1"): ProjectAccess {
    return {kind: "shared", projectId: id, builds: SharedBuilds.Allowed, role: CollabRole.Editor, visitorId};
}

function ownerHeaders(): Readonly<Record<string, string>> {
    return {[OWNER_KEY_HEADER]: server.ownerKey.value};
}

async function send(route: string, init: RequestInit = {}, access: ProjectAccess = OWNER_ACCESS): Promise<Sent> {
    const response = await server.handle(new Request(`${ORIGIN}/__project/${id}/${route}`, init), access);
    return {status: response.status, text: await response.text()};
}

async function ownerWrites(file: string): Promise<number> {
    return (await send(`file/${file}`, {method: "PUT", body: "text", headers: ownerHeaders()})).status;
}

async function visitorWrites(file: string, access: ProjectAccess = visitorAccess()): Promise<number> {
    return (await send(`file/${file}`, {method: "PUT", body: "text"}, access)).status;
}

async function moved(from: string, to: string, access: ProjectAccess = OWNER_ACCESS): Promise<number> {
    const headers = access.kind === "owner" ? ownerHeaders() : {};
    return (await send("rename", {method: "POST", headers, body: JSON.stringify({moves: [{from, to}], updates: {}})}, access)).status;
}

async function built(access: ProjectAccess = OWNER_ACCESS): Promise<BuiltProject> {
    return JSON.parse((await send("build", {method: "POST", body: "{}"}, access)).text) as BuiltProject;
}

async function changesHeld(): Promise<readonly string[]> {
    return ((await built()).heldControls?.changes ?? []).map(({who, path: file}) => `${who}: ${file}`);
}

async function controlsFor(access: ProjectAccess): Promise<Sent> {
    return await send(EDITOR_EXTENSIONS_BUNDLE_FILE, {}, access);
}

async function allowed(held: HeldControls | undefined): Promise<HeldControls | null> {
    const answer = await send(PROJECT_ALLOW_CONTROLS_ROUTE, {method: "POST", headers: ownerHeaders(), body: JSON.stringify({revision: held?.revision ?? "none"})});
    expect(answer.status).toBe(HTTP_OK);
    return (JSON.parse(answer.text) as AllowControlsResult).heldOrNull;
}

function errorIn({status, text}: Sent): readonly [number, string] {
    return [status, (JSON.parse(text) as ProjectApiError).error];
}

function joined(name: string, visitorId: string): SessionTestMember {
    const through = async (url: string, init?: HttpRequestInit) => await server.handle(new Request(new URL(url, ORIGIN), init as RequestInit), visitorAccess(visitorId)) as HttpResponseLike & StreamingResponse;
    return new SessionTestMember(new StreamedSessionTransport(through), projectSessionRoute(id), name);
}

function putFile(file: string, text: string = "text"): void {
    fs.mkdirSync(path.dirname(path.join(folder, file)), {recursive: true});
    fs.writeFileSync(path.join(folder, file), text);
}

async function open(target: ProjectServer): Promise<void> {
    server = target;
    id = (await server.openProject(folder)).id;
}

beforeEach(async () => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-controls-")));
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({workspaces: []}));
    folder = path.join(root, "game");
    notes = path.join(root, "notes");
    putFile(PROJECT_MANIFEST_FILE, JSON.stringify({name: "Game", editorExtensions: CONTROLS}));
    for (const file of [CONTROLS, COLORS, GAME, TUNING]) putFile(file);
    inputs = [CONTROLS, COLORS];
    bundleText = FIRST_BUNDLE;
    await open(startedServer());
});

afterEach(() => {
    server.close();
    fs.rmSync(root, {recursive: true, force: true});
});

describe("a project's own inspector controls", () => {
    test("go to the owner's editor without a question as long as only the owner changed their files", async () => {
        for (const file of [CONTROLS, COLORS, PROJECT_MANIFEST_FILE]) expect(await ownerWrites(file)).toBe(HTTP_OK);
        expect(await moved(GAME, "scripts/main.ts")).toBe(HTTP_OK);
        putFile(PROJECT_MANIFEST_FILE, JSON.stringify({name: "Game", editorExtensions: CONTROLS}));
        const {editorExtensionsUrl, heldControls} = await built();
        expect([editorExtensionsUrl?.includes(EDITOR_EXTENSIONS_BUNDLE_FILE), heldControls]).toEqual([true, undefined]);
        expect(await controlsFor(OWNER_ACCESS)).toEqual({status: HTTP_OK, text: FIRST_BUNDLE});
    });

    test("are held back from the owner once a visitor wrote one of their files, and go to visitors as before", async () => {
        const ana = joined("Ana", "visitor-1");
        expect(await ana.sees("Ana")).toBe(true);
        expect([await visitorWrites(COLORS), await visitorWrites(CONTROLS, visitorAccess("visitor-2"))]).toEqual([HTTP_OK, HTTP_OK]);
        ana.leave();
        const {heldControls} = await built();
        expect(heldControls?.changes).toEqual([{who: UNNAMED_VISITOR, path: CONTROLS}, {who: "Ana", path: COLORS}]);
        expect((JSON.parse((await send(PROJECT_LATEST_BUILD_ROUTE)).text) as BuiltProject).heldControls).toEqual(heldControls);
        expect(errorIn(await controlsFor(OWNER_ACCESS))).toEqual([HTTP_FORBIDDEN, CONTROLS_HELD]);
        expect(await controlsFor(visitorAccess())).toEqual({status: HTTP_OK, text: FIRST_BUNDLE});
    });

    test("are not held back for other files a visitor wrote, until the controls use one of them", async () => {
        for (const file of [GAME, TUNING, "scenes/main.scene.json", "scripts/colors.ts.txt"]) expect(await visitorWrites(file)).toBe(HTTP_OK);
        expect(await changesHeld()).toEqual([]);
        inputs = [CONTROLS, COLORS, GAME];
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: ${GAME}`]);
    });

    test("are held back for the files that decide which files a build takes, and for anything that is generated from when they use generated code", async () => {
        for (const file of [PROJECT_MANIFEST_FILE, "package.json", "tsconfig.json", "scripts/tsconfig.base.json"]) {
            const text = file === PROJECT_MANIFEST_FILE ? fs.readFileSync(path.join(folder, file), "utf8") : "{}";
            await send(`file/${file}`, {method: "PUT", body: text}, visitorAccess());
            const {heldControls} = await built();
            expect(heldControls?.changes).toEqual([{who: UNNAMED_VISITOR, path: file}]);
            expect(await allowed(heldControls)).toBe(null);
        }
        fs.mkdirSync(notes, {recursive: true});
        for (const file of ["package.json", GAME]) new KeptOthersWrites(notes).note({absolutePath: path.join(root, "another game", file), who: "Ana"});
        await visitorWrites(TUNING);
        await visitorWrites("notes.txt");
        expect(await changesHeld()).toEqual([]);
        inputs = [CONTROLS, GENERATED_RESOURCES];
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: ${TUNING}`]);
    });

    test("are held back for a write that comes without the owner's key, as the game's own code makes it", async () => {
        expect((await send(`file/${CONTROLS}`, {method: "PUT", body: "text"})).status).toBe(HTTP_OK);
        expect((await send(`file/${COLORS}`, {method: "PUT", body: "text", headers: {[OWNER_KEY_HEADER]: "guessed"}})).status).toBe(HTTP_OK);
        expect(await changesHeld()).toEqual([`${WRITER_WITHOUT_KEY}: ${CONTROLS}`, `${WRITER_WITHOUT_KEY}: ${COLORS}`]);
    });

    test("a visitor's rename counts for the file, for a whole folder, and for the files it rewrote; the owner's rename keeps what others wrote in mind", async () => {
        putFile("spare/extra.ts");
        inputs = [CONTROLS, "helpers/extra.ts"];
        expect(await moved("spare", "helpers", visitorAccess())).toBe(HTTP_OK);
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: helpers`]);
        expect(await moved("helpers", "tools")).toBe(HTTP_OK);
        inputs = [CONTROLS, "tools/extra.ts"];
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: tools`]);
        inputs = [CONTROLS, "helpers/extra.ts"];
        expect(await changesHeld()).toEqual([]);
        putFile("art/hero.png");
        putFile(TUNING, JSON.stringify({picture: "art/hero.png"}));
        inputs = [CONTROLS, TUNING];
        expect(await moved("art/hero.png", "art/player.png", visitorAccess())).toBe(HTTP_OK);
        expect([await changesHeld(), fs.readFileSync(path.join(folder, TUNING), "utf8").includes("player")]).toEqual([[`${UNNAMED_VISITOR}: ${TUNING}`], true]);
    });

    test("a write through a link inside the project counts for the file it reaches", async () => {
        fs.symlinkSync(path.join(folder, "editor"), path.join(folder, "linked"), "junction");
        expect(await visitorWrites("linked/controls.ts")).toBe(HTTP_OK);
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: ${CONTROLS}`]);
    });

    test("stay held back when the server starts again, also for a project inside the one that was shared", async () => {
        const inner = path.join(folder, "inner");
        putFile(`inner/${PROJECT_MANIFEST_FILE}`, JSON.stringify({name: "Inner", editorExtensions: CONTROLS}));
        await visitorWrites(CONTROLS);
        await visitorWrites(`inner/${CONTROLS}`);
        server.close();
        await open(startedServer());
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: ${CONTROLS}`]);
        folder = inner;
        await open(server);
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: ${CONTROLS}`]);
    });

    test("a note nobody can read holds them back too", async () => {
        fs.mkdirSync(notes, {recursive: true});
        fs.writeFileSync(path.join(notes, "spoiled.json"), "");
        const {heldControls} = await built();
        expect(heldControls?.changes).toEqual([{who: SOMEBODY, path: UNREADABLE_NOTE}]);
        expect([await allowed(heldControls), await changesHeld()]).toEqual([null, []]);
    });

    test("a write that cannot be noted is not made", async () => {
        fs.writeFileSync(notes, "a file where the folder belongs");
        expect(await visitorWrites(CONTROLS)).toBe(HTTP_INTERNAL_ERROR);
        expect([fs.readFileSync(path.join(folder, CONTROLS), "utf8"), await ownerWrites(CONTROLS)]).toEqual(["text", HTTP_OK]);
        fs.rmSync(notes);
        expect(await changesHeld()).toEqual([]);
    });

    test("a refused save of an outdated copy is no change", async () => {
        const answer = await send(`file/${CONTROLS}`, {method: "PUT", body: "other", headers: {"If-Match": `"${"0".repeat(64)}"`}}, visitorAccess());
        expect([answer.status, await changesHeld()]).toEqual([HTTP_CONFLICT, []]);
    });
});

describe("the owner's yes to changed controls", () => {
    test("lets the owner's editor have them, until a visitor writes one of their files again", async () => {
        await visitorWrites(CONTROLS);
        await visitorWrites(GAME);
        const {heldControls} = await built();
        expect([await allowed(heldControls), (await controlsFor(OWNER_ACCESS)).text, (await built()).heldControls]).toEqual([null, FIRST_BUNDLE, undefined]);
        inputs = [CONTROLS, GAME];
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: ${GAME}`]);
        inputs = [CONTROLS];
        await visitorWrites(CONTROLS);
        expect((await controlsFor(OWNER_ACCESS)).status).toBe(HTTP_FORBIDDEN);
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: ${CONTROLS}`]);
    });

    test("does not count for a change made after the question, and the answer names what has changed since", async () => {
        await visitorWrites(CONTROLS);
        const {heldControls} = await built();
        await visitorWrites(CONTROLS);
        const again = await allowed(heldControls);
        expect([again?.changes, again?.revision === heldControls?.revision]).toEqual([heldControls?.changes, false]);
        expect((await controlsFor(OWNER_ACCESS)).status).toBe(HTTP_FORBIDDEN);
        expect([await allowed(again ?? undefined), (await controlsFor(OWNER_ACCESS)).status]).toEqual([null, HTTP_OK]);
    });

    test("is for the build that was asked about: what a visitor writes meanwhile is never served before the next build has judged it", async () => {
        await visitorWrites(CONTROLS);
        const {heldControls} = await built();
        await visitorWrites("scripts/fresh.ts");
        bundleText = SECOND_BUNDLE;
        fs.writeFileSync(path.join(root, "controls.js"), SECOND_BUNDLE);
        expect([await allowed(heldControls), (await controlsFor(OWNER_ACCESS)).text]).toEqual([null, FIRST_BUNDLE]);
        inputs = [CONTROLS, "scripts/fresh.ts"];
        expect(await changesHeld()).toEqual([`${UNNAMED_VISITOR}: scripts/fresh.ts`]);
        expect((await controlsFor(OWNER_ACCESS)).status).toBe(HTTP_FORBIDDEN);
    });

    test("comes only from the owner's editor: neither a visitor nor a request without the key can give it", async () => {
        await visitorWrites(CONTROLS);
        const {heldControls} = await built();
        const ask = {method: "POST", body: JSON.stringify({revision: heldControls!.revision})};
        expect(errorIn(await send(PROJECT_ALLOW_CONTROLS_ROUTE, ask))).toEqual([HTTP_FORBIDDEN, OWNER_KEY_NEEDED]);
        expect(errorIn(await send(PROJECT_ALLOW_CONTROLS_ROUTE, {...ask, headers: ownerHeaders()}, visitorAccess()))).toEqual([HTTP_FORBIDDEN, SHARED_OWNER_ROUTE]);
        expect((await send(PROJECT_ALLOW_CONTROLS_ROUTE, {method: "POST", headers: ownerHeaders(), body: "{}"})).status).toBe(HTTP_BAD_REQUEST);
        expect((await controlsFor(OWNER_ACCESS)).status).toBe(HTTP_FORBIDDEN);
    });

    test("a project without own controls asks nothing, whatever visitors write", async () => {
        inputs = undefined;
        await visitorWrites(CONTROLS);
        const {editorExtensionsUrl, heldControls} = await built();
        expect([editorExtensionsUrl, heldControls, (await controlsFor(OWNER_ACCESS)).status]).toEqual([undefined, undefined, HTTP_NOT_FOUND]);
    });
});

import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {EDITOR_EXTENSIONS_BUNDLE_FILE, isBuildSuccess, PROJECT_EDITOR_EXTENSIONS_COPY_PATH, projectApiUrl} from "../../src/editor/project/projectServerApi";
import {readPrebuiltProjectCode} from "../../src/editor/project/prebuiltProjectCode";
import type {ProjectFileReader} from "../../src/editor/project/prebuiltProjectCode";
import type {ProjectManifest} from "../../src/engine/project/projectManifest";
import type {BuildProjectResult, OpenProjectResult} from "../../src/editor/project/projectServerApi";
import {shareEditorModules} from "../../src/editor/app/scripts/sharedEditorModules";
import {loadedFieldDrawers} from "../../src/editor/model/fieldDrawerExtensions";
import type {FieldDrawerContext} from "../../src/editor/project/editorExtensions";
import {World} from "../../src/engine/core";
import type {Component, Entity} from "../../src/engine/core";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {UiText} from "../../src/engine/ui";
import {expect, finishTest, log, TestEnd} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SERVER_ORIGIN = "http://localhost";
const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "editorExtensions-fixture-";
const EXTENSIONS_MODULE = "editor/extensions.ts";
const EXTENSION_MARKER = "fixture-editor-extension";
const DRAWN_TYPE_NAME = "Gradient";
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const QUERY_START = "?";

const MANIFEST: ProjectManifest = {name: "Extensions fixture", editorExtensions: EXTENSIONS_MODULE};
const EXTENSIONS_SOURCE = [
    `import type {EditorExtensions} from "@jsengine/editor/extensions";`,
    `import {UiText} from "@jsengine/engine/ui";`,
    ``,
    `export function registerEditorExtensions(editor: EditorExtensions): void {`,
    `    editor.registerFieldDrawer("${DRAWN_TYPE_NAME}", context => ({`,
    `        controls: [context.spawn("shown", [Object.assign(new UiText(), {text: "${EXTENSION_MARKER}"})])],`,
    `        show: () => undefined,`,
    `        edited: () => undefined,`,
    `    }));`,
    `}`,
    ``,
].join("\r\n");
const UNSHARED_ENGINE_MODULE = "@jsengine/engine/project";
const UNSHARED_IMPORT_SOURCE = `import {LaunchParameters} from "${UNSHARED_ENGINE_MODULE}";\r\nexport function registerEditorExtensions() {\r\n    return LaunchParameters;\r\n}\r\n`;
const BROKEN_EXTENSIONS_SOURCE = `export function registerEditorExtensions(editor) {\r\n    editor.registerFieldDrawer(\r\n`;

function writeProjectFile(folder: string, path: string, text: string): void {
    const target = join(folder, ...path.split("/"));
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, text);
}

function serverRequest(server: ProjectServer, route: string, init: RequestInit = {}): Promise<Response> {
    return server.handle(new Request(`${SERVER_ORIGIN}${route}`, init));
}

async function build(server: ProjectServer, id: string): Promise<BuildProjectResult> {
    const response = await serverRequest(server, projectApiUrl(`${encodeURIComponent(id)}/build`), {method: "POST", body: "{}", headers: JSON_HEADERS});
    return await response.json() as BuildProjectResult;
}

async function verifyEditorExtensions(server: ProjectServer, folder: string): Promise<void> {
    writeProjectFile(folder, PROJECT_MANIFEST_FILE, JSON.stringify(MANIFEST, null, 2) + "\n");
    writeProjectFile(folder, EXTENSIONS_MODULE, EXTENSIONS_SOURCE);
    const opened = await (await serverRequest(server, projectApiUrl("open"), {method: "POST", body: JSON.stringify({path: folder}), headers: JSON_HEADERS})).json() as OpenProjectResult;
    expect(opened.validation.ok, `the fixture manifest with "editorExtensions" validates (${JSON.stringify(opened.validation)})`);
    const extensionsRoute = projectApiUrl(`${encodeURIComponent(opened.id)}/${EDITOR_EXTENSIONS_BUNDLE_FILE}`);

    const built = await build(server, opened.id);
    if (!isBuildSuccess(built)) {
        expect(false, `the fixture builds (${JSON.stringify(built)})`);
        return;
    }
    expect(built.warnings.length === 0, `the fixture builds without warnings (${JSON.stringify(built.warnings)})`);
    const url = built.editorExtensionsUrl;
    expect(url !== undefined && url.startsWith(extensionsRoute + QUERY_START), `the build result names the extensions bundle (${url})`);
    const served = await serverRequest(server, url ?? extensionsRoute);
    const source = await served.text();
    expect(served.status === HTTP_OK && source.includes(EXTENSION_MARKER), `GET ${EDITOR_EXTENSIONS_BUNDLE_FILE} serves the bundled module (${served.status})`);

    await expectBundleDrawsWithTheEditorsEngine(source, "the bundle's field drawer builds its controls from the editor's own engine classes");

    const copied = join(folder, ...PROJECT_EDITOR_EXTENSIONS_COPY_PATH.split("/"));
    expect(existsSync(copied) && readFileSync(copied, "utf8") === source, `the build copies the extensions bundle into ${PROJECT_EDITOR_EXTENSIONS_COPY_PATH} for a plain-browser folder open`);
    const prebuilt = await readPrebuiltProjectCode(diskReader(folder), MANIFEST, built.gameTarget);
    expect(prebuilt.worker !== undefined && prebuilt.warnings.length === 0, `a plain-browser folder open finds the worker and the extensions (${JSON.stringify(prebuilt.warnings)})`);
    expect(prebuilt.editorExtensions !== undefined, "a plain-browser folder open reads the extensions bundle");

    writeProjectFile(folder, EXTENSIONS_MODULE, UNSHARED_IMPORT_SOURCE);
    const unshared = await build(server, opened.id);
    const namesImport = isBuildSuccess(unshared) && unshared.warnings.some(warning => warning.includes(`editor extensions run inside the editor and cannot import ${UNSHARED_ENGINE_MODULE}`));
    expect(namesImport, `importing an engine module the editor does not share is a build warning that names it (${JSON.stringify(unshared)})`);

    writeProjectFile(folder, EXTENSIONS_MODULE, BROKEN_EXTENSIONS_SOURCE);
    const rebuilt = await build(server, opened.id);
    if (!isBuildSuccess(rebuilt)) {
        expect(false, `a broken extensions module does not fail the game build (${JSON.stringify(rebuilt)})`);
        return;
    }
    expect(rebuilt.editorExtensionsUrl === undefined, "a broken extensions module leaves no bundle URL");
    expect(rebuilt.warnings.some(warning => warning.includes("did not build, so the editor runs without them")), `the extensions build error is a warning (${JSON.stringify(rebuilt.warnings)})`);
    expect((await serverRequest(server, extensionsRoute)).status === HTTP_NOT_FOUND, `GET ${EDITOR_EXTENSIONS_BUNDLE_FILE} is a 404 once the bundle is gone`);
    expect(!existsSync(copied), `a build without the extensions bundle removes the stale ${PROJECT_EDITOR_EXTENSIONS_COPY_PATH}`);
}

function diskReader(folder: string): ProjectFileReader {
    return {read: async path => new Uint8Array(readFileSync(join(folder, ...path.split("/"))))};
}

async function expectBundleDrawsWithTheEditorsEngine(source: string, label: string): Promise<void> {
    shareEditorModules();
    const problems: string[] = [], spawned: Component[] = [];
    const answer = {ok: true, status: HTTP_OK, text: async () => source, arrayBuffer: async () => new TextEncoder().encode(source).buffer as ArrayBuffer};
    const drawers = await loadedFieldDrawers(EDITOR_EXTENSIONS_BUNDLE_FILE, {fetch: async () => answer, reportError: text => problems.push(text)});
    const spawn = (_name: string, components: readonly Component[]): Entity => {
        spawned.push(...components);
        return spawned.length;
    };
    const context: FieldDrawerContext = {world: new World({platform: new MemoryPlatform()}), componentName: "Sky", field: {key: "gradient", kind: "custom", typeName: DRAWN_TYPE_NAME}, spawn, spawnUnder: (_parent, name, components) => spawn(name, components)};
    drawers.get(DRAWN_TYPE_NAME)?.(context, []);
    expect(problems.length === 0 && spawned[0] instanceof UiText, `${label} (${JSON.stringify(problems)})`);
}

async function main(): Promise<void> {
    if (process.argv.includes(DIST_FLAG)) {
        log("editor extensions check: skipped, a built site holds no project bundles");
        return;
    }
    if (process.versions.bun === undefined) {
        log("editor extensions check: skipped, building project bundles needs bun");
        return;
    }
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    const server = createProjectServer({repoRoot: ROOT, bun: {path: process.execPath}, browse: false});
    try {
        await verifyEditorExtensions(server, folder);
    } catch (error) {
        expect(false, `editor extensions: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
        server.close();
        rmSync(folder, {recursive: true, force: true});
    }
    finishTest("editor extensions", TestEnd.WhenIdle);
}

void main();

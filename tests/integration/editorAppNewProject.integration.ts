import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import {DialogTestWorld} from "../../src/editor/app/scripts/dialogTestWorld";
import {editorAppStorageOf} from "../../src/editor/app/scripts/editorAppStorage";
import {EditorAppNewProjectSystem} from "../../src/editor/app/scripts/newProject";
import {projectOpenerOf} from "../../src/editor/app/scripts/projectSessionOpening";
import {EditorAppStartScreenSystem} from "../../src/editor/app/scripts/startScreen";
import {provideProjectWorldHost} from "../../src/editor/model/providedProjectWorldHost";
import {editorKeyValueStorage, readRecentProjects} from "../../src/editor/model/recentProjects";
import {NEW_PROJECT_TEMPLATES} from "../../src/editor/project/newProjectTemplates";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {LaunchParameters} from "../../src/engine/project";
import {insertRenderBackendMarker} from "../../src/engine/rendering";
import {MemoryPlatform} from "../../src/engine/testing";
import {UiText, UiTextField} from "../../src/engine/ui";
import {terminalProjectWorldHost} from "../../src/toolchain/launch/terminalEditorHost";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const PARENT_PREFIX = "jsengine-new-project-";
const REMOVAL_RETRIES = 5;
const BACKEND = "pixels";
const TAKEN_NAME = "Taken";
const TAKEN_FOLDER = "taken";
const TAKEN_FILE = "notes.txt";
const PROJECT_NAME = "Space Race";
const PROJECT_FOLDER = "space-race";
const TEMPLATE = "2d";
const LOADED_LINE = /^Loaded Space Race: (\d+) entities$/;
const COUNT_GROUP = 1;
const NOT_EMPTY = "is not empty";
const OPEN_TIMEOUT_MS = 180_000;
const ANSWER_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 20;

let failures = 0;

function log(text: string): void {
    process.stdout.write(`${text}\n`);
}

function expect(condition: boolean, label: string): void {
    if (condition) {
        log(`ok ${label}`);
        return;
    }
    failures++;
    log(`FAIL ${label}`);
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

async function eventually(app: DialogTestWorld, condition: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await app.settle();
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

function formText(app: DialogTestWorld, name: string): string {
    return app.component(app.named(`newProject.${name}`), UiText).text;
}

function retype(app: DialogTestWorld, name: string, typed: string): void {
    app.component(app.named(`newProject.${name}`), UiTextField).text = typed;
}

function loadedEntityCount(app: DialogTestWorld): number {
    const match = app.project.console.log.entries.map(entry => LOADED_LINE.exec(entry.text)).find(found => found !== null);
    return match === undefined || match === null ? 0 : Number(match[COUNT_GROUP]);
}

async function verifyNewProjectFlow(server: ProjectServer, parent: string): Promise<void> {
    const app = new DialogTestWorld(new MemoryPlatform(), [EditorAppStartScreenSystem, EditorAppNewProjectSystem]);
    const withdrawHost = provideProjectWorldHost(terminalProjectWorldHost(server));
    app.world.resources.insert(LaunchParameters.fromQuery(""));
    insertRenderBackendMarker(app.world, BACKEND);
    app.project.opener = projectOpenerOf(app.world, app.project);
    const start = () => app.project.start;
    try {
        await app.settle();
        await app.click(app.named("startScreen.newProject"));
        await app.settle();
        expect(app.modalCount === 2, `New Project on the start screen opens the form over it (${app.modalCount} modals)`);
        mkdirSync(join(parent, TAKEN_FOLDER));
        writeFileSync(join(parent, TAKEN_FOLDER, TAKEN_FILE), TAKEN_NAME);
        retype(app, "parentFolder", parent);
        await app.pickDropdownOption(app.named("newProject.template"), NEW_PROJECT_TEMPLATES.indexOf(TEMPLATE));
        retype(app, "name", TAKEN_NAME);
        await app.click(app.named("newProject.create"));
        const refused = await eventually(app, () => formText(app, "problem").includes(NOT_EMPTY), ANSWER_TIMEOUT_MS);
        expect(refused && app.modalCount === 2, `a folder that is not empty is refused inline and the form stays open (${JSON.stringify(formText(app, "problem"))})`);
        retype(app, "name", PROJECT_NAME);
        await app.typeAndSubmit(app.named("newProject.parentFolder"), "");
        const folder = join(parent, PROJECT_FOLDER);
        const opened = await eventually(app, () => start()?.phase === "opened" || (start()?.newProjectProblem ?? "").length > 0, OPEN_TIMEOUT_MS);
        const closed = opened && await eventually(app, () => app.modalCount === 0, ANSWER_TIMEOUT_MS);
        expect(closed && start()?.phase === "opened", `Create makes the project, opens it and closes both modals (${start()?.phase}; ${start()?.newProjectProblem})`);
        const manifest = existsSync(join(folder, PROJECT_MANIFEST_FILE)) ? JSON.parse(readFileSync(join(folder, PROJECT_MANIFEST_FILE), "utf8")) as {name?: unknown} : undefined;
        expect(manifest?.name === PROJECT_NAME, `the project is written to ${folder} under the name typed (${JSON.stringify(manifest)})`);
        const recent = readRecentProjects(editorKeyValueStorage(editorAppStorageOf(app.world)));
        expect(recent[0]?.name === PROJECT_NAME && recent[0].path === folder, `it heads the recent projects (${JSON.stringify(recent[0])})`);
        const loaded = await eventually(app, () => loadedEntityCount(app) > 0, OPEN_TIMEOUT_MS);
        expect(loaded && app.project.session?.services?.name === PROJECT_NAME, `its editor worker loads the start scene (${loadedEntityCount(app)} entities)`);
        const errors = app.project.console.log.entries.filter(entry => entry.level === "error").map(entry => entry.text);
        expect(errors.length === 0, `no errors on the console (${JSON.stringify(errors)})`);
    } finally {
        app.project.session?.dispose();
        withdrawHost();
        app.dispose();
    }
}

async function main(): Promise<void> {
    if (process.argv.includes(DIST_FLAG)) {
        log("editor app new project check: skipped, a built site holds no project server");
        return;
    }
    if (process.versions.bun === undefined || typeof (globalThis as {Worker?: unknown}).Worker !== "function") {
        log("editor app new project check: skipped, making and building a project needs bun");
        return;
    }
    const parent = mkdtempSync(join(tmpdir(), PARENT_PREFIX));
    const server = createProjectServer({repoRoot: ROOT, bun: {path: process.execPath}, browse: false});
    try {
        await verifyNewProjectFlow(server, parent);
    } catch (error) {
        expect(false, `editor app new project: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    } finally {
        server.close();
        rmSync(parent, {recursive: true, force: true, maxRetries: REMOVAL_RETRIES});
    }
    if (failures > 0) {
        console.error(`${failures} editor app new project failures`);
        process.exit(1);
    }
    log("editor app new project OK");
    process.exit(0);
}

void main();

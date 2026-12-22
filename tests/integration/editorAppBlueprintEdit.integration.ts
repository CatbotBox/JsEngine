import {existsSync, readFileSync} from "fs";
import {join, resolve} from "path";
import type {ProjectServer} from "../../src/editor/desktop";
import {openFakeWorkspace} from "../../src/editor/app/scripts/appTestWorkspace";
import {BlueprintViewTestWorld} from "../../src/editor/app/scripts/blueprintViewTestHarness";
import {GRAPH_SETTINGS_TYPE_NAME, ROLES_KEY} from "../../src/editor/app/scripts/blueprintGraphSettingDetails";
import {ADD_LISTED_KEY} from "../../src/editor/app/scripts/blueprintDetailsSections";
import {nameListTypeName} from "../../src/editor/app/scripts/blueprintNameListDetails";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {FakeEditorWorld} from "../../src/editor/model/fakeEditorWorld";
import {ProjectPanel} from "../../src/editor/model/projectPanel";
import {projectServerServicesOf} from "../../src/editor/model/projectServerServices";
import {ProjectServerClient} from "../../src/editor/project/projectServerClient";
import type {Entity} from "../../src/engine/core";
import {MemoryPlatform} from "../../src/engine/testing";
import {appWaitsFor, copyProjectSources, createBuildingProjectServer, serverFetch, withServedProject} from "../support/editorProjectServer";
import {expect, finishTest, log} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SOURCE_PROJECT = join(ROOT, "tests", "support", "blueprintProject");
const FIXTURE_PREFIX = "editorAppBlueprintEdit-";
const PROJECT_NAME = "Blueprint fixture";
const FOLDER = "blueprints";
const TYPED_NAME = "enemyChaser";
const CREATED_PATH = "blueprints/enemyChaser.blueprint.json";
const CREATED_COMPONENT = "EnemyChaser";
const CHOSEN_ROLES = "Server";
const REQUIRED_COMPONENT = "Mover";
const REPORT_TIMEOUT_MS = 60_000;
const FIRST_WIDGET = 0;
const NO_REBUILDS = false;

interface SavedGraph {
    readonly component: {readonly name: string, readonly category: string, readonly requires: readonly string[]};
    readonly settings: {readonly after: readonly string[], readonly roles: string};
    readonly nodes: readonly {readonly type: string}[];
}

function savedGraph(folder: string): SavedGraph | undefined {
    const path = join(folder, ...CREATED_PATH.split("/"));
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) as SavedGraph : undefined;
}

function fieldWidget(app: BlueprintViewTestWorld, typeName: string, key: string): Entity | undefined {
    const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
    return forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined)?.drawer.widgets[FIRST_WIDGET];
}

async function pickInto(app: BlueprintViewTestWorld, typeName: string, key: string, query: string): Promise<boolean> {
    const widget = fieldWidget(app, typeName, key);
    if (widget === undefined) return false;
    await app.pickFrom(widget, query);
    await app.settled();
    return true;
}

async function verifyNewBlueprintEditing(server: ProjectServer, folder: string): Promise<void> {
    const client = await ProjectServerClient.connect(serverFetch(server));
    if (client === undefined) {
        expect(false, "the project server answers as a project server");
        return;
    }
    const opened = await client.open(folder);
    const events = client.events(opened.id);
    const app = new BlueprintViewTestWorld(new MemoryPlatform(), "pixels");
    let panel: ProjectPanel | undefined;
    try {
        const session = openFakeWorkspace(app.project, new FakeEditorWorld().client, client.files(opened.id, PROJECT_NAME, events));
        session.services = projectServerServicesOf(client, opened.id, folder, PROJECT_NAME);
        await app.settle();
        const workspace = app.project.workspace!, prompts = app.project.prompts;
        panel = new ProjectPanel(workspace, {prompts, rebuildsOnCodeChange: NO_REBUILDS, openBlueprint: path => app.project.blueprints.open(path)});
        panel.bind();
        const creating = panel.createBlueprint(FOLDER);
        const asked = await appWaitsFor(app, () => prompts.pending.length > 0, REPORT_TIMEOUT_MS);
        expect(asked, "New Blueprint in the blueprints folder asks for a name");
        if (!asked) return;
        prompts.pending.shift()!.answer(TYPED_NAME);
        await creating;
        const shown = await appWaitsFor(app, () => app.project.blueprints.active?.path === CREATED_PATH && app.project.blueprints.active.report !== undefined, REPORT_TIMEOUT_MS);
        const editor = app.project.blueprints.active, created = savedGraph(folder);
        expect(shown && created?.component.name === CREATED_COMPONENT && created.component.category === workspace.session.project.name && created.nodes.map(node => node.type).join() === "event.tick",
            `the answer ${TYPED_NAME} writes ${CREATED_PATH} with the component ${CREATED_COMPONENT}, the project's category and a Tick node, and opens it with its report (${JSON.stringify(created)})`);
        if (!shown || editor === undefined) return;
        const system = editor.report?.systems?.[0];
        expect(editor.report?.components?.includes(REQUIRED_COMPONENT) === true && system !== undefined, `the report offers ${REQUIRED_COMPONENT} to require and a system to run after (${JSON.stringify([editor.report?.components, editor.report?.systems])})`);
        if (system === undefined) return;
        const edited = await pickInto(app, nameListTypeName("requires"), ADD_LISTED_KEY, REQUIRED_COMPONENT)
            && await pickInto(app, nameListTypeName("after"), ADD_LISTED_KEY, system)
            && await pickInto(app, GRAPH_SETTINGS_TYPE_NAME, ROLES_KEY, CHOSEN_ROLES);
        expect(edited && editor.undo.history.doneOldestFirst.join() === "Require Component,Run After System,Set Roles", `the Inspector's Requires, Runs after and Runs on rows edit the graph, one undo step each (${JSON.stringify(editor.undo.history.doneOldestFirst)})`);
        const reportBefore = editor.report;
        await editor.save();
        const saved = await appWaitsFor(app, () => savedGraph(folder)?.settings.roles === CHOSEN_ROLES, REPORT_TIMEOUT_MS), graph = savedGraph(folder);
        expect(saved && graph?.component.requires.join() === REQUIRED_COMPONENT && graph.settings.after.join() === system,
            `saving writes requires ${REQUIRED_COMPONENT}, after ${system} and roles ${CHOSEN_ROLES} to ${CREATED_PATH} (${JSON.stringify(graph)})`);
        const reported = await appWaitsFor(app, () => editor.report !== reportBefore && !editor.dirty, REPORT_TIMEOUT_MS);
        expect(reported && editor.report?.problems.length === 0, `the project server reports the saved graph without problems (${JSON.stringify(editor.report?.problems)})`);
    } finally {
        panel?.dispose();
        app.dispose();
        events.close();
    }
}

async function main(): Promise<void> {
    if (process.argv.includes(DIST_FLAG)) {
        log("editor app blueprint edit check: skipped, a built site holds no project bundles");
        return;
    }
    if (process.versions.bun === undefined) {
        log("editor app blueprint edit check: skipped, reporting blueprints needs bun");
        return;
    }
    await withServedProject({prefix: FIXTURE_PREFIX, label: "editor app blueprint edit", fill: folder => copyProjectSources(SOURCE_PROJECT, folder)}, createBuildingProjectServer(), verifyNewBlueprintEditing);
    finishTest("editor app blueprint edit");
}

void main();

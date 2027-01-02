import {existsSync, readFileSync} from "fs";
import {join, resolve} from "path";
import type {ProjectServer} from "../../src/editor/desktop";
import {openFakeWorkspace} from "../../src/editor/app/scripts/appTestWorkspace";
import {BlueprintViewTestWorld} from "../../src/editor/app/scripts/blueprintViewTestHarness";
import {NEW_RESOURCE_BUTTON_NAME} from "../../src/editor/app/scripts/blueprintGraphDetails";
import {GRAPH_SETTINGS_TYPE_NAME, ROLES_KEY} from "../../src/editor/app/scripts/blueprintGraphSettingDetails";
import {ADD_LISTED_KEY} from "../../src/editor/app/scripts/blueprintDetailsSections";
import {openDocumentsOf} from "../../src/editor/app/scripts/changedDocuments";
import {nameListTypeName} from "../../src/editor/app/scripts/blueprintNameListDetails";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {FakeEditorWorld} from "../../src/editor/model/fakeEditorWorld";
import {addNodes} from "../../src/editor/model/blueprints/blueprintGraphActions";
import {authorSchemaEdit} from "../../src/editor/model/schemaAuthoring";
import {addSchemaField, renameSchemaField} from "../../src/editor/model/schemaEdits";
import {SCHEMA_ROOT} from "../../src/editor/model/schemaStructs";
import {ProjectPanel} from "../../src/editor/model/projectPanel";
import {projectServerServicesOf} from "../../src/editor/model/projectServerServices";
import {VISITOR} from "../../src/editor/model/projectSharingAccess";
import {ownerRightsOf} from "../../src/editor/project/ownerRights";
import {ProjectServerClient} from "../../src/editor/project/projectServerClient";
import type {Entity} from "../../src/engine/core";
import {MemoryPlatform} from "../../src/engine/testing";
import {appWaitsFor, copyProjectSources, createBuildingProjectServer, serverFetch, withServedProject} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const SOURCE_PROJECT = join(ROOT, "tests", "support", "blueprintProject");
const FIXTURE_PREFIX = "editorAppBlueprintEdit-";
const PROJECT_NAME = "Blueprint fixture";
const FOLDER = "blueprints";
const TYPED_NAME = "enemyChaser";
const CREATED_PATH = "blueprints/enemyChaser.blueprint.json";
const CREATED_COMPONENT = "EnemyChaser";
const CHOSEN_ROLES = "Server";
const REQUIRED_COMPONENT = "Mover";
const RESOURCE_NAME = "Ammo";
const RESOURCE_PATH = "assets/ammo.asset.json";
const RESOURCE_FIELD = "rounds";
const RENAMED_RESOURCE_FIELD = "bullets";
const NEW_NODE_PLACE: readonly [number, number] = [0, 640];
const TAKEN_RESOURCE_NAME = "BlueprintConfig";
const REPORT_TIMEOUT_MS = 60_000;
const FIRST_WIDGET = 0;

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

async function verifyNewResource(app: BlueprintViewTestWorld): Promise<void> {
    const {prompts, blueprints} = app.project, workspace = app.project.workspace!;
    const titlesOf = (name: string): readonly string[] => blueprints.active?.report?.palette.map(entry => entry.title).filter(title => title.includes(`${name}.`)).sort() ?? [];
    await app.click(app.entityNamed(NEW_RESOURCE_BUTTON_NAME));
    const isAsked = (): Promise<boolean> => appWaitsFor(app, () => prompts.pending.length > 0, REPORT_TIMEOUT_MS);
    if (!await isAsked()) {
        expect(false, "New resource… in the blueprint's details asks for a name");
        return;
    }
    const named = prompts.pending.shift()!;
    expect(named.options.validate?.(TAKEN_RESOURCE_NAME)?.includes("already the name") === true, `a name that a resource of the project has is refused (${named.options.validate?.(TAKEN_RESOURCE_NAME)})`);
    named.answer(RESOURCE_NAME);
    await isAsked();
    prompts.pending.shift()!.answer(RESOURCE_PATH);
    const files = workspace.session.files;
    const exists = async (): Promise<boolean> => (await files.list()).some(entry => entry.path === RESOURCE_PATH);
    let isWritten = false;
    for (const deadline = performance.now() + REPORT_TIMEOUT_MS; !isWritten && performance.now() < deadline; isWritten = await exists()) await app.settle();
    expect(isWritten, `the two answers write ${RESOURCE_PATH}`);
    const references = blueprints.editors()!;
    await authorSchemaEdit(workspace, RESOURCE_PATH, "Add rounds", addSchemaField(SCHEMA_ROOT, RESOURCE_FIELD, "number", () => undefined), references);
    const nodes = ["Add To", "Get", "Set"].map(verb => `${verb} Resource Field ${RESOURCE_NAME}.${RESOURCE_FIELD}`), expected = [...nodes, `Resource Changed ${RESOURCE_NAME}.${RESOURCE_FIELD}`].sort();
    const offered = await appWaitsFor(app, () => titlesOf(RESOURCE_NAME).length > 0, REPORT_TIMEOUT_MS);
    expect(offered && titlesOf(RESOURCE_NAME).join() === expected.join(), `the palette of the open blueprint offers the new resource's field without an edit of the blueprint (${titlesOf(RESOURCE_NAME).join()})`);
    const editor = blueprints.active!, field = `${RESOURCE_NAME}.${RESOURCE_FIELD}`, renamed = `${RESOURCE_NAME}.${RENAMED_RESOURCE_FIELD}`;
    addNodes(editor, [{type: "resource.get", at: NEW_NODE_PLACE, values: {field}}]);
    await authorSchemaEdit(workspace, RESOURCE_PATH, "Rename rounds", renameSchemaField(SCHEMA_ROOT, RESOURCE_FIELD, RENAMED_RESOURCE_FIELD), references);
    const reportsOnly = (name: string): Promise<boolean> => appWaitsFor(app, () => titlesOf(RESOURCE_NAME).some(title => title.endsWith(name)) && editor.text?.includes(name) === true && editor.report?.problems.length === 0, REPORT_TIMEOUT_MS);
    expect(await reportsOnly(renamed), `a renamed field of the resource is renamed in the open blueprint's unsaved node, and the project server reports no problem (${JSON.stringify(editor.report?.problems)})`);
    await workspace.undoLast();
    expect(await reportsOnly(field) && editor.text?.includes(renamed) === false, `undoing the rename renames the node back (${JSON.stringify(editor.report?.problems)})`);
}

async function verifyNewBlueprintEditing(server: ProjectServer, folder: string): Promise<void> {
    const client = await ProjectServerClient.connect(serverFetch(server), ownerRightsOf(server.ownerKey.value));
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
        session.services = projectServerServicesOf(client, {id: opened.id, path: folder, name: PROJECT_NAME}, VISITOR);
        await app.settle();
        const workspace = app.project.workspace!, prompts = app.project.prompts;
        panel = new ProjectPanel(workspace, {prompts, documents: openDocumentsOf(app.project, workspace), openBlueprint: path => app.project.blueprints.open(path), openCode: path => app.project.code.open(path)});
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
        await verifyNewResource(app);
    } finally {
        panel?.dispose();
        app.dispose();
        events.close();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withServedProject({prefix: FIXTURE_PREFIX, label: "editor app blueprint edit", fill: folder => copyProjectSources(SOURCE_PROJECT, folder)}, createBuildingProjectServer(), verifyNewBlueprintEditing);
    finishTest("editor app blueprint edit");
}

void main();

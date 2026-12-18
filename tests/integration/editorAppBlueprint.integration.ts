import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from "fs";
import {basename, join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import {BlueprintViewTestWorld} from "../../src/editor/app/scripts/blueprintViewTestHarness";
import {nodeBoxesOf, pinEndAnchor} from "../../src/editor/app/scripts/blueprintNodeBoxes";
import {openFakeWorkspace} from "../../src/editor/app/scripts/appTestWorkspace";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {UNZOOMED} from "../../src/editor/model/blueprints";
import type {BlueprintEditor, BlueprintPoint, BlueprintReportPinDirection} from "../../src/editor/model/blueprints";
import {FakeEditorWorld} from "../../src/editor/model/fakeEditorWorld";
import {projectServerServicesOf} from "../../src/editor/model/projectServerServices";
import type {GameTarget} from "../../src/editor/project/editorSettings";
import type {HttpRequestInit, HttpResponseLike} from "../../src/editor/project/httpFetch";
import {isBuildSuccess, isRebuiltEvent, PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_REBUILT} from "../../src/editor/project/projectServerApi";
import {ProjectServerClient} from "../../src/editor/project/projectServerClient";
import type {ServerEventStream, StreamingResponse} from "../../src/editor/project/serverEvents";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import type {Modifiers} from "../../src/engine/input";
import {HALF} from "../../src/engine/math";
import {MemoryPlatform} from "../../src/engine/testing";
import {UiListSelection, UiPicker, UiPickerList, UiPickerState, UiTooltip} from "../../src/engine/ui";
import type {RenderBackendKind} from "../../src/engine/rendering";
import {EntityQuery, NULL_ENTITY} from "../../src/engine/core";
import type {Entity} from "../../src/engine/core";

const ROOT = resolve(__dirname, "..", "..");
const DIST_FLAG = "--dist";
const SERVER_ORIGIN = "http://localhost";
const SOURCE_PROJECT = join(ROOT, "tests", "support", "blueprintProject");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "editorAppBlueprint-";
const FIXTURE_REMOVAL_RETRIES = 5;
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(["generated", ".jsengine"]);
const WEB_PIXELS: GameTarget = {target: "web", backend: "pixels"};
const GRAPH_PATH = "blueprints/bumper.blueprint.json";
const GENERATED_GRAPH = "generated/blueprints/bumper.ts";
const EDITED_NODE = "countEntered";
const EDITED_PIN = "value";
const TYPED_VALUE = "7";
const SAVED_VALUE = 7;
const GENERATED_EDIT = `row.bumper.entered += ${SAVED_VALUE};`;
const PROJECT_NAME = "Blueprint fixture";
const BAD_LINK_FROM = "stayed.other";
const BAD_LINK_TO = "remember.value";
const BAD_LINK_NODE = "remember";
const OFF_PATH_MESSAGE = "reads stayed.other, which stayed gives only to nodes that run after it on the same execution path";
const PAN_FROM: BlueprintPoint = {x: 60, y: 30};
const PAN_TO: BlueprintPoint = {x: 20, y: 30};
const EMPTY_SPOT: BlueprintPoint = {x: 4, y: 40};
const DRAG_STEPS = 4;
const BUILD_TIMEOUT_MS = 180_000;
const REPORT_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 20;
const COMMAND = {ctrl: true};
const ZOOM_BACKENDS: readonly RenderBackendKind[] = ["cells", "pixels"];
const ZOOMED_MOVED_NODE = "countExited";
const ZOOMED_DRAG: BlueprintPoint = {x: 6, y: 2};
const GOOD_LINK_FROM = "entered.other";
const PALETTE_BACKEND: RenderBackendKind = "pixels";
const PALETTE_NAME = "blueprintPalette";
const GROUP_MARKER = " ▸";
const BACK_MARKER = "‹ ";
const FIELDS_GROUP = "Fields ▸";
const GET_FIELD_GROUP = "Get Field ▸";
const OWN_COMPONENT_GROUP = "Bumper ▸";
const OWN_FIELD = "entered";
const OWN_FIELD_QUERY = "bumper.entered";
const PREVIEWED_ROWS = 5;
const RENAMED_VARIABLE = "lastOther";
const RENAMED_VARIABLE_FIELDS = "blueprint.variable.3";
const TYPED_VARIABLE = "lastHit";

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function serverFetch(server: ProjectServer) {
    return async (url: string, init?: HttpRequestInit) => await server.handle(new Request(new URL(url, SERVER_ORIGIN), init as RequestInit)) as unknown as HttpResponseLike & StreamingResponse;
}

function copyProject(folder: string): void {
    cpSync(SOURCE_PROJECT, folder, {recursive: true, filter: source => !SKIPPED_FOLDERS.has(basename(source))});
}

async function appWaitsFor(app: BlueprintViewTestWorld, condition: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await new Promise(done => setTimeout(done, POLL_INTERVAL_MS));
        await app.settle();
    }
    return true;
}

function savedGraph(folder: string): {nodes: {id: string, values: Record<string, unknown>}[], links: [string, string][]} {
    return JSON.parse(readFileSync(join(folder, ...GRAPH_PATH.split("/")), "utf8"));
}

class GraphPointer {
    public constructor(private readonly app: BlueprintViewTestWorld) {
    }

    public pin(reference: string, direction: BlueprintReportPinDirection): BlueprintPoint {
        const canvas = this.app.canvas, layout = canvas.editor.layout!;
        return pinEndAnchor(layout, nodeBoxesOf(layout, canvas.view, this.app.project.blueprints.look.placementStep), reference, direction)!;
    }

    public header(nodeId: string): BlueprintPoint {
        const canvas = this.app.canvas, box = nodeBoxesOf(canvas.editor.layout!, canvas.view, this.app.project.blueprints.look.placementStep).get(nodeId)!;
        return {x: box.left + box.width * HALF, y: box.top + box.header * HALF};
    }

    public async drag(from: BlueprintPoint, to: BlueprintPoint, button: PointerButton = PointerButton.Left): Promise<void> {
        const start = this.onScreen(from), end = this.onScreen(to);
        await this.app.frame({type: "pointerMove", ...start, ...NO_MODIFIERS}, {type: "pointerDown", button, ...start, ...NO_MODIFIERS});
        for (let step = 1; step <= DRAG_STEPS; step++) {
            const share = step / DRAG_STEPS;
            await this.app.frame({type: "pointerMove", x: start.x + (end.x - start.x) * share, y: start.y + (end.y - start.y) * share, ...NO_MODIFIERS});
        }
        await this.app.frame({type: "pointerUp", button, ...end, ...NO_MODIFIERS});
    }

    public async click(at: BlueprintPoint, button: PointerButton = PointerButton.Left): Promise<void> {
        await this.drag(at, at, button);
    }

    public async chord(key: Key, modifiers: Partial<Modifiers>): Promise<void> {
        await this.app.frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS, ...modifiers}, {type: "keyUp", key, ...NO_MODIFIERS, ...modifiers});
    }

    private onScreen(local: BlueprintPoint): BlueprintPoint {
        const box = this.app.project.blueprints.placement.box!;
        return {x: box.left + local.x, y: box.top + local.y};
    }
}

function namedEntity(app: BlueprintViewTestWorld, name: string): Entity | undefined {
    let found: Entity | undefined;
    new EntityQuery(app.world, [UiTooltip]).stream({}, {includeEntity: true}).forEach(({entity}) => {
        if (app.world.entityManager.nameOf(entity) === name) found = entity;
    });
    return found;
}

async function verifyBlueprintEditing(server: ProjectServer, folder: string): Promise<void> {
    const client = await ProjectServerClient.connect(serverFetch(server));
    if (client === undefined) {
        expect(false, "the project server answers as a project server");
        return;
    }
    const opened = await client.open(folder);
    const built = await client.build(opened.id, WEB_PIXELS);
    expect(isBuildSuccess(built), `the blueprint fixture builds for the editor (${JSON.stringify(built)})`);
    if (!isBuildSuccess(built)) return;
    const events = client.events(opened.id);
    const rebuilds: unknown[] = [], buildFailures: unknown[] = [];
    events.on(PROJECT_EVENT_REBUILT, data => {
        if (isRebuiltEvent(data)) rebuilds.push(data);
    });
    events.on(PROJECT_EVENT_BUILD_FAILED, data => buildFailures.push(data));
    const app = new BlueprintViewTestWorld(new MemoryPlatform(), "cells");
    const pointer = new GraphPointer(app);
    try {
        const session = openFakeWorkspace(app.project, new FakeEditorWorld().client, client.files(opened.id, PROJECT_NAME, events));
        session.services = projectServerServicesOf(client, opened.id, folder, PROJECT_NAME);
        await app.settle();
        app.project.blueprints.open(GRAPH_PATH);
        const reported = await appWaitsFor(app, () => app.project.blueprints.active?.report !== undefined && app.project.blueprints.placement.box !== undefined, REPORT_TIMEOUT_MS);
        const editor = app.project.blueprints.active;
        expect(reported && editor !== undefined && editor.report!.problems.length === 0, `the app opens ${GRAPH_PATH} and the project server reports it without problems (${JSON.stringify(editor?.report?.problems)})`);
        if (!reported || editor === undefined) return;

        await pointer.click(pointer.header(EDITED_NODE));
        const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
        const binding = forms.map(form => form.bindingOf(`blueprint.node.${EDITED_NODE}`, EDITED_PIN)).find(found => found !== undefined);
        expect(binding !== undefined, `selecting ${EDITED_NODE} shows its ${EDITED_PIN} input in the Inspector`);
        if (binding === undefined) return;
        await app.typeAndSubmit(binding.drawer.widgets[0], TYPED_VALUE);
        await app.settled();
        const rebuildsBeforeSave = rebuilds.length;
        await pointer.click(EMPTY_SPOT);
        await pointer.chord(Key.S, COMMAND);
        const saved = await appWaitsFor(app, () => savedGraph(folder).nodes.find(node => node.id === EDITED_NODE)?.values[EDITED_PIN] === SAVED_VALUE && !editor.dirty, REPORT_TIMEOUT_MS);
        expect(saved, `Ctrl+S on the canvas writes ${EDITED_NODE}.${EDITED_PIN} = ${SAVED_VALUE} to ${GRAPH_PATH} on disk`);
        const rebuilt = await appWaitsFor(app, () => rebuilds.length > rebuildsBeforeSave, BUILD_TIMEOUT_MS);
        const generated = existsSync(join(folder, GENERATED_GRAPH)) ? readFileSync(join(folder, GENERATED_GRAPH), "utf8") : "";
        expect(rebuilt && buildFailures.length === 0 && generated.includes(GENERATED_EDIT), `the save rebuilds the project, and ${GENERATED_GRAPH} adds the new value: ${GENERATED_EDIT} (${JSON.stringify(buildFailures)})`);

        await pointer.drag(PAN_FROM, PAN_TO, PointerButton.Middle);
        await pointer.drag(pointer.pin(BAD_LINK_FROM, "out"), pointer.pin(BAD_LINK_TO, "in"));
        expect(editor.document!.links.some(([from, to]) => from === BAD_LINK_FROM && to === BAD_LINK_TO), `dragging ${BAD_LINK_FROM} onto ${BAD_LINK_TO} links them`);
        await pointer.chord(Key.S, COMMAND);
        const savedLink = await appWaitsFor(app, () => savedGraph(folder).links.some(([from, to]) => from === BAD_LINK_FROM && to === BAD_LINK_TO) && !editor.dirty, REPORT_TIMEOUT_MS);
        expect(savedLink, `Ctrl+S writes the link ${BAD_LINK_FROM} -> ${BAD_LINK_TO} to disk`);
        const flagged = await appWaitsFor(app, () => editor.report?.problems.some(problem => problem.nodeId === BAD_LINK_NODE && problem.message === OFF_PATH_MESSAGE) === true, REPORT_TIMEOUT_MS);
        const node = namedEntity(app, `blueprintNode.${BAD_LINK_NODE}`);
        const tooltip = node === undefined ? "" : app.component(node, UiTooltip).text;
        expect(flagged && tooltip.includes(OFF_PATH_MESSAGE), `the report puts the problem on ${BAD_LINK_NODE}, and its node's tooltip says it (${JSON.stringify(editor.report?.problems)})`);
    } finally {
        app.dispose();
        events.close();
    }
}

async function verifyZoomedEditingIn(backend: RenderBackendKind, client: ProjectServerClient, projectId: string, folder: string, events: ServerEventStream): Promise<void> {
    const app = new BlueprintViewTestWorld(new MemoryPlatform(), backend);
    const pointer = new GraphPointer(app);
    try {
        const session = openFakeWorkspace(app.project, new FakeEditorWorld().client, client.files(projectId, PROJECT_NAME, events));
        session.services = projectServerServicesOf(client, projectId, folder, PROJECT_NAME);
        await app.settle();
        app.project.blueprints.open(GRAPH_PATH);
        const reported = await appWaitsFor(app, () => app.project.blueprints.active?.report !== undefined && app.project.blueprints.placement.box !== undefined, REPORT_TIMEOUT_MS);
        const editor = app.project.blueprints.active;
        expect(reported && editor !== undefined, `the ${backend} look opens ${GRAPH_PATH} again with its report`);
        if (!reported || editor === undefined) return;
        await pointer.chord(Key.Minus, COMMAND);
        await pointer.chord(Key.Minus, COMMAND);
        const view = app.canvas.view, scale = view.scale;
        expect(view.zoom < UNZOOMED, `in the ${backend} look, Ctrl+- twice zooms the graph out (to ${view.zoom})`);
        const [beforeX, beforeY] = editor.document!.nodes.find(node => node.id === ZOOMED_MOVED_NODE)!.at, from = pointer.header(ZOOMED_MOVED_NODE);
        await pointer.drag(from, {x: from.x + ZOOMED_DRAG.x, y: from.y + ZOOMED_DRAG.y});
        const moved = editor.document!.nodes.find(node => node.id === ZOOMED_MOVED_NODE)!.at, expected = [beforeX + Math.round(ZOOMED_DRAG.x / scale.x), beforeY + Math.round(ZOOMED_DRAG.y / scale.y)];
        expect(moved[0] === expected[0] && moved[1] === expected[1], `in the ${backend} look, zoomed out, dragging ${ZOOMED_MOVED_NODE} by its header moves it by the pointer's travel in graph units (${JSON.stringify(moved)}, expected ${JSON.stringify(expected)})`);
        await pointer.drag(pointer.pin(GOOD_LINK_FROM, "out"), pointer.pin(BAD_LINK_TO, "in"));
        const links = editor.document!.links;
        const relinked = links.some(([source, target]) => source === GOOD_LINK_FROM && target === BAD_LINK_TO) && !links.some(([source, target]) => source === BAD_LINK_FROM && target === BAD_LINK_TO);
        expect(relinked, `in the ${backend} look, zoomed out, dragging ${GOOD_LINK_FROM} onto ${BAD_LINK_TO} replaces the link from ${BAD_LINK_FROM}`);
    } finally {
        app.dispose();
    }
}

function paletteShown(app: BlueprintViewTestWorld): {readonly rows: readonly string[], readonly highlighted: string | undefined} {
    const palette = app.entity(PALETTE_NAME), list = app.component(palette, UiPickerState).list, items = app.component(palette, UiPicker).items;
    if (list === NULL_ENTITY) return {rows: [], highlighted: undefined};
    const rows = app.component(list, UiPickerList).filtered.map(item => items[item].label);
    return {rows, highlighted: rows[app.component(list, UiListSelection).cursor]};
}

async function pressUntilHighlighted(app: BlueprintViewTestWorld, row: string): Promise<boolean> {
    for (let tries = 0; tries < paletteShown(app).rows.length; tries++) {
        if (paletteShown(app).highlighted === row) return true;
        await app.press(Key.Down);
    }
    return false;
}

async function verifyPaletteBrowsingIn(app: BlueprintViewTestWorld, pointer: GraphPointer): Promise<void> {
    await pointer.click(EMPTY_SPOT, PointerButton.Right);
    const top = paletteShown(app).rows;
    expect(top.length > 0 && top.every(row => row.endsWith(GROUP_MARKER)) && top.includes(FIELDS_GROUP), `a right click opens the palette on its categories, each a group (${JSON.stringify(top)})`);
    const reached = await pressUntilHighlighted(app, FIELDS_GROUP);
    await app.press(Key.Enter);
    const fields = paletteShown(app);
    expect(reached && fields.rows[0] === `${BACK_MARKER}Fields` && fields.rows.includes(GET_FIELD_GROUP), `Enter on ${FIELDS_GROUP} opens its kinds under a back row (${JSON.stringify(fields.rows)})`);
    await pressUntilHighlighted(app, GET_FIELD_GROUP);
    await app.press(Key.Right);
    await pressUntilHighlighted(app, OWN_COMPONENT_GROUP);
    await app.press(Key.Enter);
    const ownFields = paletteShown(app);
    expect(ownFields.rows.includes(OWN_FIELD) && ownFields.highlighted !== ownFields.rows[0], `Get Field ▸ ${OWN_COMPONENT_GROUP} lists the blueprint's own fields, with the first highlighted (${JSON.stringify(ownFields)})`);
    await app.press(Key.Backspace);
    expect(paletteShown(app).highlighted === OWN_COMPONENT_GROUP, `Backspace goes back up to the components with ${OWN_COMPONENT_GROUP} highlighted`);
    await app.frame({type: "text", text: OWN_FIELD_QUERY});
    const searched = paletteShown(app).rows;
    expect(searched.includes(`Get Field Bumper.${OWN_FIELD}`) && !searched.some(row => row.endsWith(GROUP_MARKER)), `a query searches every entry flat (${JSON.stringify(searched.slice(0, PREVIEWED_ROWS))})`);
    await app.press(Key.Escape);
}

async function verifyVariableRenameOnBlur(app: BlueprintViewTestWorld, pointer: GraphPointer, editor: BlueprintEditor): Promise<void> {
    const forms = [...app.world.resources.getOrCreate(EditorAppFieldForms).forms];
    const binding = forms.map(form => form.bindingOf(RENAMED_VARIABLE_FIELDS, "name")).find(found => found !== undefined);
    expect(binding !== undefined, `the blueprint details show the ${RENAMED_VARIABLE} variable's name`);
    if (binding === undefined) return;
    const depth = editor.undo.depth, reportBefore = editor.report;
    await app.focus(binding.drawer.widgets[0]);
    await app.frame({type: "text", text: TYPED_VARIABLE});
    await pointer.click(EMPTY_SPOT);
    await app.settled();
    const renamed = editor.document!.variables.some(variable => variable.name === TYPED_VARIABLE) && editor.document!.nodes.find(node => node.id === BAD_LINK_NODE)?.values.variable === TYPED_VARIABLE;
    expect(renamed && editor.undo.depth === depth + 1, `typing ${TYPED_VARIABLE} into ${RENAMED_VARIABLE}'s name and clicking the canvas renames it and its node, one undo step (depth ${editor.undo.depth - depth})`);
    const reported = await appWaitsFor(app, () => editor.report !== reportBefore && editor.report?.nodes.some(node => node.id === BAD_LINK_NODE) === true, REPORT_TIMEOUT_MS);
    const variableProblems = editor.report?.problems.filter(problem => problem.message.includes(RENAMED_VARIABLE) || problem.message.includes(TYPED_VARIABLE)) ?? [];
    expect(reported && variableProblems.length === 0, `the project server reports the graph again with no problem about the renamed variable (${JSON.stringify(editor.report?.problems)})`);
}

async function verifyPaletteAndRename(client: ProjectServerClient, projectId: string, folder: string, events: ServerEventStream): Promise<void> {
    const app = new BlueprintViewTestWorld(new MemoryPlatform(), PALETTE_BACKEND);
    const pointer = new GraphPointer(app);
    try {
        const session = openFakeWorkspace(app.project, new FakeEditorWorld().client, client.files(projectId, PROJECT_NAME, events));
        session.services = projectServerServicesOf(client, projectId, folder, PROJECT_NAME);
        await app.settle();
        app.project.blueprints.open(GRAPH_PATH);
        const reported = await appWaitsFor(app, () => app.project.blueprints.active?.report?.palette.length !== undefined && app.project.blueprints.placement.box !== undefined, REPORT_TIMEOUT_MS);
        const editor = app.project.blueprints.active;
        expect(reported && editor !== undefined, `the ${PALETTE_BACKEND} look opens ${GRAPH_PATH} with its palette`);
        if (!reported || editor === undefined) return;
        await verifyPaletteBrowsingIn(app, pointer);
        await verifyVariableRenameOnBlur(app, pointer, editor);
    } finally {
        app.dispose();
    }
}

async function verifyZoomedEditing(server: ProjectServer, folder: string): Promise<void> {
    const client = await ProjectServerClient.connect(serverFetch(server));
    if (client === undefined) {
        expect(false, "the project server answers again for the zoomed checks");
        return;
    }
    const opened = await client.open(folder);
    const events = client.events(opened.id);
    try {
        for (const backend of ZOOM_BACKENDS) await verifyZoomedEditingIn(backend, client, opened.id, folder, events);
        await verifyPaletteAndRename(client, opened.id, folder, events);
    } finally {
        events.close();
    }
}

async function main(): Promise<void> {
    if (process.argv.includes(DIST_FLAG)) {
        log("editor app blueprint check: skipped, a built site holds no project bundles");
        return;
    }
    if (process.versions.bun === undefined) {
        log("editor app blueprint check: skipped, building projects needs bun");
        return;
    }
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    copyProject(folder);
    const server = createProjectServer({repoRoot: ROOT, bun: {path: process.execPath}, browse: false});
    try {
        await verifyBlueprintEditing(server, folder);
        await verifyZoomedEditing(server, folder);
    } catch (error) {
        expect(false, `editor app blueprint: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    } finally {
        server.close();
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
    if (failures > 0) {
        console.error(`${failures} editor app blueprint failures`);
        process.exit(1);
    }
    log("editor app blueprint OK");
    process.exit(0);
}

void main();

import {HIERARCHY_ENTITY_HOOK, hookSelector, INSPECTOR_COMPONENT_HOOK, INSPECTOR_FIELD_HOOK} from "../project/editorUiHooks";
import type {SmokeFile, SmokeFlow, SmokeHost} from "./smokeFlows";
import {visibleElementsScript} from "./smokeUi";
import type {SmokeUi} from "./smokeUi";
import {
    COMMANDS,
    dockPanel,
    dockTab,
    ENTITY_ROWS,
    pauseScript,
    PROJECT_BUDGET_MS,
    projectItem,
    runFromMenu,
    showDockTab,
} from "./editorSmokeSteps";
import {FLOATING_DOCK, FLOATING_SCENE_OVERLAY, floatFromTabMenu, noFloatingWindows, showOffscreen} from "./viewportSmokeSteps";
import {floatingWindowShowing, projectFolderOf} from "./reloadSmokeSteps";

interface DroppedField {
    readonly component: string;
    readonly field: string;
    readonly before: string;
}

interface FieldDrop {
    readonly file: string;
    readonly field: DroppedField;
}

const INSPECTOR_DROPPABLE_SUFFIXES: readonly string[] = [
    ".prefab.json", ".pattern.json", ".spriteanim.json", ".textanim.json", ".curve.json", ".png", ".jpg", ".jpeg", ".ppm", ".obj", ".wav", ".ogg", ".mp3",
];
const SCENE_DROPPABLE_SUFFIXES: readonly string[] = [".prefab.json", ".pattern.json", ".png", ".jpg", ".jpeg", ".ppm", ".obj"];
const UNOFFERED_FOLDERS: readonly string[] = ["generated", "web", "icon"];
const MAX_DROPPED_FILES = 6;
const MAX_PROBED_ENTITIES = 10;
const INSPECTOR_SETTLE_MS = 300;
const PROJECT_SEARCH = `${dockPanel("project")} input[type="search"]`;
const FLOATING_INSPECTOR = `${FLOATING_DOCK} ${dockPanel("inspector")}`;
const INSPECTOR_COMPONENTS = `${FLOATING_INSPECTOR} ${hookSelector(INSPECTOR_COMPONENT_HOOK)}`;
const NO_SEARCH = "";
const PATH_SEPARATOR = "/";
const ENTITY_IDS_SCRIPT = `${visibleElementsScript(ENTITY_ROWS)}.map(row => row.getAttribute(${JSON.stringify(HIERARCHY_ENTITY_HOOK)}))`;

function baseNameOf(path: string): string {
    return path.slice(path.lastIndexOf(PATH_SEPARATOR) + 1);
}

function searchProjectScript(text: string): string {
    return `(() => {
        const search = document.querySelector(${JSON.stringify(PROJECT_SEARCH)});
        if (search === null) return false;
        search.value = ${JSON.stringify(text)};
        search.dispatchEvent(new Event("input", {bubbles: true}));
        return true;
    })()`;
}

function dragEventScript(selector: string, type: string): string {
    return `(() => {
        const item = document.querySelector(${JSON.stringify(selector)});
        if (item === null) return false;
        item.dispatchEvent(new DragEvent(${JSON.stringify(type)}, {bubbles: true, cancelable: true, dataTransfer: new DataTransfer()}));
        return true;
    })()`;
}

function fieldRow(field: DroppedField): string {
    return `${FLOATING_INSPECTOR} ${hookSelector(INSPECTOR_COMPONENT_HOOK, field.component)} ${hookSelector(INSPECTOR_FIELD_HOOK, field.field)}`;
}

function fieldTextScript(field: DroppedField): string {
    return `(document.querySelector(${JSON.stringify(`${fieldRow(field)} input`)})?.value ?? null)`;
}

const ACCEPTING_FIELD_SCRIPT = `(() => {
    for (const row of document.querySelectorAll(${JSON.stringify(`${FLOATING_INSPECTOR} ${hookSelector(INSPECTOR_FIELD_HOOK)}`)})) {
        const component = row.closest(${JSON.stringify(hookSelector(INSPECTOR_COMPONENT_HOOK))})?.getAttribute(${JSON.stringify(INSPECTOR_COMPONENT_HOOK)});
        for (const input of row.querySelectorAll("input")) {
            const over = new DragEvent("dragover", {bubbles: true, cancelable: true, dataTransfer: new DataTransfer()});
            input.dispatchEvent(over);
            input.dispatchEvent(new DragEvent("dragleave", {bubbles: true, dataTransfer: new DataTransfer()}));
            if (over.defaultPrevented && component !== undefined && component !== null) {
                return {component, field: row.getAttribute(${JSON.stringify(INSPECTOR_FIELD_HOOK)}), before: input.value};
            }
        }
    }
    return null;
})()`;

function dropOnFieldScript(field: DroppedField): string {
    return `(() => {
        const input = document.querySelector(${JSON.stringify(`${fieldRow(field)} input`)});
        if (input === null) return false;
        const bounds = input.getBoundingClientRect();
        const at = {bubbles: true, cancelable: true, clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2};
        const over = new DragEvent("dragover", {...at, dataTransfer: new DataTransfer()});
        input.dispatchEvent(over);
        const drop = new DragEvent("drop", {...at, dataTransfer: new DataTransfer()});
        input.dispatchEvent(drop);
        return over.defaultPrevented && drop.defaultPrevented;
    })()`;
}

const DROP_ON_SCENE_SCRIPT = `(() => {
    const overlay = document.querySelector(${JSON.stringify(FLOATING_SCENE_OVERLAY)});
    if (overlay === null) return "no Scene overlay";
    const bounds = overlay.getBoundingClientRect();
    const at = {bubbles: true, cancelable: true, clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2};
    const over = new DragEvent("dragover", {...at, dataTransfer: new DataTransfer()});
    overlay.dispatchEvent(over);
    if (!over.defaultPrevented) return "the Scene view refused the dragged asset";
    overlay.dispatchEvent(new DragEvent("drop", {...at, dataTransfer: new DataTransfer()}));
    return null;
})()`;

function offeredFiles(files: readonly SmokeFile[], suffixes: readonly string[]): SmokeFile[] {
    return files
        .filter(file => suffixes.some(suffix => file.path.endsWith(suffix)) && !file.path.split(PATH_SEPARATOR).some(segment => UNOFFERED_FOLDERS.includes(segment)))
        .sort((a, b) => a.bytes - b.bytes)
        .slice(0, MAX_DROPPED_FILES);
}

async function startDragging(ui: SmokeUi, path: string): Promise<void> {
    await showDockTab(ui, "project");
    ui.expect(await ui.read<boolean>(searchProjectScript(baseNameOf(path))), "the Project panel has no search field");
    await ui.waitFor(`${path} to be listed in the Project panel`, async () => await ui.read<boolean>(`document.querySelector(${JSON.stringify(projectItem(path))}) !== null`));
    ui.expect(await ui.read<boolean>(dragEventScript(projectItem(path), "dragstart")), `${path} vanished from the Project panel before the drag started`);
}

async function endDragging(ui: SmokeUi, path: string): Promise<void> {
    await ui.read<boolean>(dragEventScript(projectItem(path), "dragend"));
    await ui.read<boolean>(searchProjectScript(NO_SEARCH));
}

async function acceptingField(ui: SmokeUi, inspectorUi: SmokeUi, files: readonly SmokeFile[]): Promise<FieldDrop | undefined> {
    for (const file of files) {
        await startDragging(ui, file.path);
        const field = await inspectorUi.read<DroppedField | null>(ACCEPTING_FIELD_SCRIPT);
        await endDragging(ui, file.path);
        if (field !== null) return {file: file.path, field};
    }
    return undefined;
}

async function findFieldDrop(ui: SmokeUi, inspectorUi: SmokeUi, files: readonly SmokeFile[]): Promise<FieldDrop | undefined> {
    const entities = (await ui.read<string[]>(ENTITY_IDS_SCRIPT)).slice(0, MAX_PROBED_ENTITIES);
    for (const entity of entities) {
        await ui.click(`${dockPanel("hierarchy")} ${hookSelector(HIERARCHY_ENTITY_HOOK, entity)}`, `hierarchy entity ${entity}`);
        await ui.read<boolean>(pauseScript(INSPECTOR_SETTLE_MS));
        if (!await inspectorUi.isVisible(INSPECTOR_COMPONENTS)) continue;
        const found = await acceptingField(ui, inspectorUi, files);
        if (found !== undefined) return found;
    }
    return undefined;
}

async function fieldDropSteps(ui: SmokeUi, host: SmokeHost, files: readonly SmokeFile[]): Promise<string> {
    const offered = offeredFiles(files, INSPECTOR_DROPPABLE_SUFFIXES);
    if (offered.length === 0) return "the project has no asset file an Inspector field takes, so no field drop was checked";
    await floatFromTabMenu(ui, "inspector");
    const window = await floatingWindowShowing(ui, host, "inspector");
    const inspectorUi = ui.onPage(window);
    await ui.waitForNone(dockTab("inspector"), "the Inspector tab in the main window");
    await showOffscreen(inspectorUi, window, "the floating Inspector window");
    const drop = await findFieldDrop(ui, inspectorUi, offered);
    if (drop === undefined) return `no Inspector field of the first ${MAX_PROBED_ENTITIES} entities takes ${offered.map(file => file.path).join(", ")}, so no field drop was checked`;
    const {file, field} = drop;
    const label = `${field.component}.${field.field}`;
    await startDragging(ui, file);
    const dropped = await inspectorUi.read<boolean>(dropOnFieldScript(field));
    await endDragging(ui, file);
    ui.expect(dropped, `the floating Inspector's ${label} field did not take ${file} dropped from the main window`);
    let shown: string | null = null;
    await inspectorUi.waitFor(`${label} to show ${file} after the drop`, async () => (shown = await inspectorUi.read<string | null>(fieldTextScript(field))) === file)
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; it shows ${String(shown)}`));
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await inspectorUi.waitFor(`Edit > Undo to put ${label} back to "${field.before}"`, async () => await inspectorUi.read<string | null>(fieldTextScript(field)) === field.before);
    return `dropped ${file} from the main window's Project panel on ${label} in floating window ${window.id}, then undid it`;
}

async function sceneDropSteps(ui: SmokeUi, host: SmokeHost, files: readonly SmokeFile[]): Promise<string> {
    const file = offeredFiles(files, SCENE_DROPPABLE_SUFFIXES)[0];
    if (file === undefined) return "the project has no mesh, image or prefab to drop in the Scene view, so no Scene drop was checked";
    await floatFromTabMenu(ui, "scene");
    const window = await floatingWindowShowing(ui, host, "scene");
    const sceneUi = ui.onPage(window);
    await showOffscreen(sceneUi, window, "the floating Scene window");
    await sceneUi.waitForVisible(FLOATING_SCENE_OVERLAY, "the floating Scene view");
    const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
    await startDragging(ui, file.path);
    const refused = await sceneUi.read<string | null>(DROP_ON_SCENE_SCRIPT);
    await endDragging(ui, file.path);
    if (refused !== null) ui.fail(`dropping ${file.path} from the main window's Project panel on the floating Scene view: ${refused}`);
    await ui.waitFor(`more hierarchy entity rows than ${rowsBefore} after dropping ${file.path} on the floating Scene view`, async () => await ui.visibleCount(ENTITY_ROWS) > rowsBefore);
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after Edit > Undo");
    return `dropped ${file.path} from the main window's Project panel on the Scene view in floating window ${window.id}: it created an entity, which was then undone`;
}

export const floatingAssetDropFlow: SmokeFlow = {
    name: "floatingAssetDrop",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        await noFloatingWindows(ui, host, "every floating window to have closed before assets are dropped across windows");
        const files = await host.filesIn(await projectFolderOf(ui, host));
        try {
            note(await fieldDropSteps(ui, host, files));
            note(await sceneDropSteps(ui, host, files));
        } finally {
            await ui.read<boolean>(searchProjectScript(NO_SEARCH)).catch(() => undefined);
            await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
            await noFloatingWindows(ui, host, "Reset Layout to close the floating windows").catch(() => undefined);
        }
    },
};

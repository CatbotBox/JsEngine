import {DOCK_PANEL_HOOK, HIERARCHY_ENTITY_HOOK, hookSelector, UI_FRAMES_HOOK, UI_OVERLAY_HOOK, UI_PRIMARY_BOX_HOOK, UI_PRIMARY_BOX_SEPARATOR} from "../project/editorUiHooks";
import {FIRST_SCENE_VIEW, UI_VIEW_ID} from "../project/dockPanelIds";
import type {SmokeFlow} from "./smokeFlows";
import type {SmokeElementPoint, SmokeUi} from "./smokeUi";
import type {SmokeModifier} from "./smokeInput";
import {COMMANDS, ENTITY_ROWS, PROJECT_BUDGET_MS, runFromMenu, SELECTED_ENTITY_ROWS, showDockTab} from "./editorSmokeSteps";

interface OverlayBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

const UI_OVERLAY = hookSelector(UI_OVERLAY_HOOK, UI_VIEW_ID);
const HIERARCHY_PANEL = hookSelector(DOCK_PANEL_HOOK, "hierarchy");
const FREE_NODE_CANDIDATES: readonly string[] = ["fpsCounter", "swarmStats"];
const NO_FRAMES = 0;
const RESUMED_FRAMES = 3;
const BOX_FRACTIONS = 4;
const DRAG_FRACTION_X = -0.12;
const MOVED_FRACTION = 0.02;
const SAME_FRACTION = 0.005;
const HALF = 0.5;
const TOGGLE: readonly SmokeModifier[] = ["control"];

function overlayAttributeScript(attribute: string): string {
    return `document.querySelector(${JSON.stringify(UI_OVERLAY)})?.getAttribute(${JSON.stringify(attribute)}) ?? null`;
}

function rowHandleScript(name: string): string {
    return `[...document.querySelectorAll(${JSON.stringify(ENTITY_ROWS)})].find(row => (row.textContent ?? "").trim() === ${JSON.stringify(name)})?.dataset.entity ?? null`;
}

function boxOf(text: string | null): OverlayBox | undefined {
    if (text === null || text.length === 0) return undefined;
    const values = text.split(UI_PRIMARY_BOX_SEPARATOR).map(Number);
    if (values.length !== BOX_FRACTIONS || values.some(value => !Number.isFinite(value))) return undefined;
    const [left, top, right, bottom] = values;
    return {left, top, right, bottom};
}

function hasArea(box: OverlayBox): boolean {
    return box.right > box.left && box.bottom > box.top;
}

function centreOf(box: OverlayBox): SmokeElementPoint {
    return {x: (box.left + box.right) * HALF, y: (box.top + box.bottom) * HALF};
}

async function uiFrames(ui: SmokeUi): Promise<number> {
    return Number(await ui.read<string | null>(overlayAttributeScript(UI_FRAMES_HOOK)) ?? NO_FRAMES);
}

async function primaryBox(ui: SmokeUi): Promise<OverlayBox | undefined> {
    return boxOf(await ui.read<string | null>(overlayAttributeScript(UI_PRIMARY_BOX_HOOK)));
}

async function waitForBox(ui: SmokeUi, description: string, accepts: (box: OverlayBox | undefined) => boolean): Promise<OverlayBox | undefined> {
    const seen: {box: OverlayBox | undefined} = {box: undefined};
    await ui.waitFor(description, async () => accepts(seen.box = await primaryBox(ui)));
    return seen.box;
}

async function waitForSelected(ui: SmokeUi, names: readonly string[], description: string): Promise<void> {
    await ui.waitFor(description, async () => {
        const selected = await ui.texts(SELECTED_ENTITY_ROWS);
        return selected.length === names.length && names.every(name => selected.includes(name));
    });
}

async function uiViewFlowSteps(ui: SmokeUi, note: (text: string) => void): Promise<void> {
    await showDockTab(ui, UI_VIEW_ID);
    await ui.waitFor("the UI view to present frames", async () => await uiFrames(ui) > NO_FRAMES);
    const first = await uiFrames(ui);
    await ui.waitFor("the UI view to keep presenting frames", async () => await uiFrames(ui) >= first + RESUMED_FRAMES);
    const rows = await ui.texts(ENTITY_ROWS);
    const name = FREE_NODE_CANDIDATES.find(candidate => rows.includes(candidate));
    if (name === undefined) {
        note("no free-placed UI node to edit in this project, so only the UI view's frames were checked");
        return;
    }
    const handle = await ui.read<string | null>(rowHandleScript(name));
    if (handle === null) ui.fail(`the ${name} row has no entity handle`);
    await ui.click(`${HIERARCHY_PANEL} ${hookSelector(HIERARCHY_ENTITY_HOOK, handle)}`, `the ${name} row`);
    await waitForSelected(ui, [name], `${name} to be selected from the Hierarchy`);
    const start = await waitForBox(ui, `the UI view to outline ${name}`, box => box !== undefined);
    if (start === undefined) ui.fail(`the UI view outlined no ${name}`);
    if (!hasArea(start)) {
        note(`${name} has an empty outline in the UI view, so only selecting it from the Hierarchy and the UI view's frames were checked`);
        return;
    }
    const centre = centreOf(start);
    await ui.clickAt(UI_OVERLAY, centre, `Ctrl+click on ${name} in the UI view`, TOGGLE);
    await waitForSelected(ui, [], `Ctrl+click in the UI view to deselect ${name}`);
    await waitForBox(ui, "the UI view to drop the outline", box => box === undefined);
    await ui.clickAt(UI_OVERLAY, centre, `a click on ${name} in the UI view`);
    await waitForSelected(ui, [name], `a click in the UI view to pick ${name}`);
    await waitForBox(ui, `the UI view to outline the picked ${name}`, box => box !== undefined);
    await ui.drag(UI_OVERLAY, UI_OVERLAY, `dragging ${name} left in the UI view`, {x: centre.x + DRAG_FRACTION_X, y: centre.y}, centre);
    await waitForBox(ui, `${name} to move left`, box => box !== undefined && box.left < start.left - MOVED_FRACTION);
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await waitForBox(ui, `undo to put ${name} back`, box => box !== undefined && Math.abs(box.left - start.left) < SAME_FRACTION);
}

export const uiViewFlow: SmokeFlow = {
    name: "uiView",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, note}) {
        try {
            await uiViewFlowSteps(ui, note);
        } finally {
            await showDockTab(ui, FIRST_SCENE_VIEW).catch(() => undefined);
        }
    },
};

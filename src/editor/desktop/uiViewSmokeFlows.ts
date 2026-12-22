import {DOCK_PANEL_HOOK, HIERARCHY_ENTITY_HOOK, hookSelector, UI_FRAMES_HOOK, UI_OVERLAY_HOOK, UI_PRIMARY_BOX_HOOK, UI_PRIMARY_BOX_SEPARATOR} from "../project/editorUiHooks";
import {FIRST_SCENE_VIEW, GAME_VIEW_ID, UI_VIEW_ID} from "../project/dockPanelIds";
import type {DrawnCoverage} from "./capturedViews";
import type {SmokeFlow, SmokeHost, SmokeRegion} from "./smokeFlows";
import type {SmokeElementPoint, SmokeUi} from "./smokeUi";
import type {SmokeModifier} from "./smokeInput";
import {COMMANDS, ENTITY_ROWS, PROJECT_BUDGET_MS, runFromMenu, SELECTED_ENTITY_ROWS, setPlaying, showDockTab} from "./editorSmokeSteps";

interface OverlayBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

const UI_OVERLAY = hookSelector(UI_OVERLAY_HOOK, UI_VIEW_ID);
const HIERARCHY_PANEL = hookSelector(DOCK_PANEL_HOOK, "hierarchy");
const FREE_NODE_CANDIDATES: readonly string[] = ["fpsCounter", "swarmStats"];
const OUTLINED_NODE_CANDIDATES: readonly string[] = ["titlePanel"];
const PLAYED_UI_CANDIDATES: readonly string[] = ["swarmStats"];
const NO_FRAMES = 0;
const NO_PIXELS = 0;
const NO_AREA = 0;
const RESUMED_FRAMES = 3;
const BOX_FRACTIONS = 4;
const DRAG_FRACTION_X = -0.12;
const MOVED_FRACTION = 0.02;
const SAME_FRACTION = 0.005;
const HALF = 0.5;
const OUTLINE_BAND_START_X = 0.25;
const OUTLINE_BAND_END_X = 0.75;
const OUTLINE_BAND_HEIGHT = 0.25;
const MIN_OUTLINE_COLUMN_SHARE = 0.9;
const MAX_OUTLINE_ROW_SHARE = 0.5;
const MIN_PLAYED_UI_SHARE_OF_GAME = 0.5;
const PLAYING = true;
const EDITING = false;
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

function centreOf(box: OverlayBox): SmokeElementPoint {
    return {x: (box.left + box.right) * HALF, y: (box.top + box.bottom) * HALF};
}

function hasArea(box: OverlayBox | undefined): box is OverlayBox {
    return box !== undefined && box.right - box.left > NO_AREA && box.bottom - box.top > NO_AREA;
}

function topBorderBandOf(box: OverlayBox): SmokeRegion {
    const width = box.right - box.left;
    return {
        left: box.left + width * OUTLINE_BAND_START_X,
        top: box.top,
        right: box.left + width * OUTLINE_BAND_END_X,
        bottom: box.top + (box.bottom - box.top) * OUTLINE_BAND_HEIGHT,
    };
}

function isHorizontalLine(coverage: DrawnCoverage | undefined): boolean {
    return coverage !== undefined && coverage.drawnRows > NO_PIXELS
        && coverage.drawnColumns >= coverage.widthPx * MIN_OUTLINE_COLUMN_SHARE
        && coverage.drawnRows <= coverage.heightPx * MAX_OUTLINE_ROW_SHARE;
}

function coverageText(coverage: DrawnCoverage | undefined): string {
    return coverage === undefined ? "nothing captured" : `${coverage.drawnColumns}/${coverage.widthPx} columns, ${coverage.drawnRows}/${coverage.heightPx} rows drawn`;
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

async function selectFromHierarchy(ui: SmokeUi, name: string): Promise<void> {
    const handle = await ui.read<string | null>(rowHandleScript(name));
    if (handle === null) ui.fail(`the ${name} row has no entity handle`);
    await ui.click(`${HIERARCHY_PANEL} ${hookSelector(HIERARCHY_ENTITY_HOOK, handle)}`, `the ${name} row`);
    await waitForSelected(ui, [name], `${name} to be selected from the Hierarchy`);
}

async function deselectInUiView(ui: SmokeUi, name: string, box: OverlayBox): Promise<void> {
    await ui.clickAt(UI_OVERLAY, centreOf(box), `Ctrl+click on ${name} in the UI view`, TOGGLE);
    await waitForSelected(ui, [], `Ctrl+click in the UI view to deselect ${name}`);
    await waitForBox(ui, "the UI view to drop the outline", box => box === undefined);
}

async function drawnPixelsOf(host: SmokeHost, viewport: string): Promise<number> {
    return (await host.viewports()).find(each => each.id === viewport)?.drawnPixels ?? NO_PIXELS;
}

async function editFreeNode(ui: SmokeUi, rows: readonly string[], note: (text: string) => void): Promise<void> {
    const name = FREE_NODE_CANDIDATES.find(candidate => rows.includes(candidate));
    if (name === undefined) {
        note("no free-placed UI node to edit in this project, so no UI node was moved");
        return;
    }
    await selectFromHierarchy(ui, name);
    const start = await waitForBox(ui, `the UI view to outline ${name}`, box => box !== undefined);
    if (!hasArea(start)) {
        note(`${name} has no area while editing, so no UI node was moved`);
        return;
    }
    const centre = centreOf(start);
    await deselectInUiView(ui, name, start);
    await ui.clickAt(UI_OVERLAY, centre, `a click on ${name} in the UI view`);
    await waitForSelected(ui, [name], `a click in the UI view to pick ${name}`);
    await waitForBox(ui, `the UI view to outline the picked ${name}`, box => box !== undefined);
    await ui.drag(UI_OVERLAY, UI_OVERLAY, `dragging ${name} left in the UI view`, {x: centre.x + DRAG_FRACTION_X, y: centre.y}, centre);
    await waitForBox(ui, `${name} to move left`, box => box !== undefined && box.left < start.left - MOVED_FRACTION);
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await waitForBox(ui, `undo to put ${name} back`, box => box !== undefined && Math.abs(box.left - start.left) < SAME_FRACTION);
}

async function checkNodeOutline(ui: SmokeUi, host: SmokeHost, name: string): Promise<void> {
    await selectFromHierarchy(ui, name);
    const box = await waitForBox(ui, `the UI view to outline ${name}`, hasArea);
    if (!hasArea(box)) ui.fail(`the UI view outlined no ${name}`);
    await deselectInUiView(ui, name, box);
    const band = topBorderBandOf(box);
    const seen: {coverage: DrawnCoverage | undefined} = {coverage: undefined};
    try {
        await ui.waitFor(`the UI view to draw the border of ${name}`, async () => isHorizontalLine(seen.coverage = await host.drawnCoverageIn(UI_OVERLAY, band)));
    } catch (error) {
        ui.fail(`${error instanceof Error ? error.message : String(error)} (top band: ${coverageText(seen.coverage)})`);
    }
}

async function checkPlayedUi(ui: SmokeUi, host: SmokeHost): Promise<void> {
    await setPlaying(ui, PLAYING);
    const playedFrom = await uiFrames(ui);
    const seen = {ui: NO_PIXELS, game: NO_PIXELS};
    try {
        await ui.waitFor("the UI view to draw the played UI like the Game view", async () => {
            seen.ui = await drawnPixelsOf(host, UI_VIEW_ID);
            seen.game = await drawnPixelsOf(host, GAME_VIEW_ID);
            return await uiFrames(ui) >= playedFrom + RESUMED_FRAMES && seen.ui > NO_PIXELS && seen.ui >= seen.game * MIN_PLAYED_UI_SHARE_OF_GAME;
        });
    } catch (error) {
        ui.fail(`${error instanceof Error ? error.message : String(error)} (UI view ${seen.ui} drawn pixels; Game view ${seen.game})`);
    } finally {
        await setPlaying(ui, EDITING);
    }
}

async function uiViewFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    await showDockTab(ui, UI_VIEW_ID);
    await ui.waitFor("the UI view to present frames", async () => await uiFrames(ui) > NO_FRAMES);
    const first = await uiFrames(ui);
    await ui.waitFor("the UI view to keep presenting frames", async () => await uiFrames(ui) >= first + RESUMED_FRAMES);
    const rows = await ui.texts(ENTITY_ROWS);
    await editFreeNode(ui, rows, note);
    const outlined = OUTLINED_NODE_CANDIDATES.find(candidate => rows.includes(candidate));
    if (outlined === undefined) note("no outlined UI node in this project, so no border was checked");
    else await checkNodeOutline(ui, host, outlined);
    if (PLAYED_UI_CANDIDATES.some(candidate => rows.includes(candidate))) await checkPlayedUi(ui, host);
    else note("no UI that fills in play in this project, so the played UI was not checked");
}

export const uiViewFlow: SmokeFlow = {
    name: "uiView",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await uiViewFlowSteps(ui, host, note);
        } finally {
            await showDockTab(ui, FIRST_SCENE_VIEW).catch(() => undefined);
        }
    },
};

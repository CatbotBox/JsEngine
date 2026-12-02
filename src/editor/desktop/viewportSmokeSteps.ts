import {
    DOCK_STACK_HOOK,
    DOCK_WINDOW_HOOK,
    EDITOR_VIEWPORT_HOOK,
    hookSelector,
    MODAL_HOOK,
    SCENE_CAMERA_HOOK,
    SCENE_FRAMES_HOOK,
    SCENE_OVERLAY_HOOK,
} from "../project/editorUiHooks";
import type {DockPanelId, SceneViewId} from "../project/dockPanelIds";
import {MAIN_DOCK_WINDOW} from "../../engine/ui/dock/dockLayout";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import type {SmokeHost, SmokeViewport, SmokeWindowPage} from "./smokeFlows";
import type {SmokeModifier} from "./smokeInput";
import type {SmokeElementPoint, SmokeUi} from "./smokeUi";
import {
    ARIA_PRESSED,
    closeMenus,
    COMMANDS,
    createFromTemplate,
    dockTab,
    ENTITY_ROWS,
    menuCommandEnabled,
    pauseScript,
    POPUP,
    popupCommand,
    runFromMenu,
    SELECTED_ENTITY_ROWS,
    SPRITE_TEMPLATE,
    toolbarCommand,
    TRUE_TEXT,
} from "./editorSmokeSteps";
import type {TemplateCommand} from "./editorSmokeSteps";

export interface CreatedEntity {
    readonly template: TemplateCommand;
    readonly rowsBefore: number;
}

interface ScenePickView {
    readonly page: SmokeUi;
    readonly overlay: string;
    readonly view: SceneViewId;
}

export interface ViewportFit {
    readonly viewportWidth: number;
    readonly viewportHeight: number;
    readonly canvasWidth: number;
    readonly canvasHeight: number;
}

export const DOCK_STACK = hookSelector(DOCK_STACK_HOOK);
export const MAIN_DOCK = hookSelector(DOCK_WINDOW_HOOK, MAIN_DOCK_WINDOW);
export const FLOATING_DOCK = `${hookSelector(DOCK_WINDOW_HOOK)}:not(${MAIN_DOCK})`;
export const FLOATING_SCENE_OVERLAY = `${FLOATING_DOCK} ${hookSelector(SCENE_OVERLAY_HOOK)}`;
export const GAME_VIEW_ID = "game";
export const ADD_TAB_SUBMENU = "addTab";
export const SPLIT_DROP_POINT: SmokeElementPoint = {x: 0.9, y: 0.6};
const MIN_VIEWPORT_DRAWN_PIXELS = 1;
const VIEWPORT_DRAW_TIMEOUT_MS = 20_000;
const BASELINE_DRAW_TIMEOUT_MS = 5_000;
const PICK_TIMEOUT_MS = 3_000;
const SCENE_CAMERA_SETTLE_MS = 500;
const TOGGLE_MODIFIERS: readonly SmokeModifier[] = ["control"];
export function viewportFitScript(id: string): string {
    return `(() => {
    const viewport = document.querySelector(${JSON.stringify(hookSelector(EDITOR_VIEWPORT_HOOK, id))});
    const canvas = viewport === null ? undefined : [...viewport.querySelectorAll("canvas")].find(canvas => canvas.style.display !== "none");
    if (canvas === undefined) return null;
    const outer = viewport.getBoundingClientRect();
    const inner = canvas.getBoundingClientRect();
    return {viewportWidth: outer.width, viewportHeight: outer.height, canvasWidth: inner.width, canvasHeight: inner.height};
})()`;
}

const MIN_CANVAS_FILL = 0.9;
const CANVAS_FIT_TOLERANCE_PX = 1;
const PICKABLE_TEMPLATES: readonly TemplateCommand[] = [SPRITE_TEMPLATE, {command: "entity.createMesh", name: "Mesh"}];
const ORTHOGRAPHIC_PICKABLE_TEMPLATES: readonly TemplateCommand[] = [SPRITE_TEMPLATE];
const ORTHOGRAPHIC_CAMERA_PREFIX = "2d ";
const SETTLE_SCRIPT = pauseScript(SCENE_CAMERA_SETTLE_MS);
const OFFSCREEN_FLOATING_BOUNDS: DockBounds = {x: -20_000, y: -20_000, width: 640, height: 400};
export const FLOATING_SCENE_FRAMES_SCRIPT = `(() => {
    const frames = document.querySelector(${JSON.stringify(FLOATING_SCENE_OVERLAY)})?.getAttribute(${JSON.stringify(SCENE_FRAMES_HOOK)});
    return frames === null || frames === undefined ? null : Number(frames);
})()`;
const VISIBILITY_STATE_SCRIPT = "document.visibilityState";
export const VISIBLE_DOCUMENT: DocumentVisibilityState = "visible";
export const NO_FRAMES = 0;
export const RESUMED_FRAMES = 3;
export const PROJECT_SETTINGS = hookSelector(MODAL_HOOK, "projectSettings");

function sameStackScript(first: DockPanelId, second: DockPanelId): string {
    const stackOf = (panel: DockPanelId): string => `document.querySelector(${JSON.stringify(dockTab(panel))})?.closest(${JSON.stringify(DOCK_STACK)})`;
    return `(() => {
        const first = ${stackOf(first)};
        return first !== null && first !== undefined && first === ${stackOf(second)};
    })()`;
}

export async function inSameStack(ui: SmokeUi, first: DockPanelId, second: DockPanelId): Promise<boolean> {
    return await ui.read<boolean>(sameStackScript(first, second));
}

export async function undoCreationFromMenu(ui: SmokeUi, rowsBefore: number): Promise<void> {
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after Edit > Undo");
}

export function boundsText(bounds: DockBounds | null): string {
    return bounds === null ? "none" : `${bounds.x},${bounds.y} ${bounds.width}x${bounds.height}`;
}

export async function onlyFloatingWindow(ui: SmokeUi, host: SmokeHost, description: string, replacing?: SmokeWindowPage): Promise<SmokeWindowPage> {
    const fresh = (): SmokeWindowPage[] => host.floatingWindows().filter(window => window.id !== replacing?.id);
    await ui.waitFor(`${description} to be the only floating window`, async () => host.floatingWindows().length === 1 && fresh().length === 1);
    return fresh()[0];
}

export async function noFloatingWindows(ui: SmokeUi, host: SmokeHost, description: string): Promise<void> {
    await ui.waitFor(description, async () => host.floatingWindows().length === 0);
}

export async function floatFromTabMenu(ui: SmokeUi, panel: DockPanelId): Promise<void> {
    await ui.rightClick(dockTab(panel), `the ${panel} tab`);
    await ui.click(popupCommand(COMMANDS.floatTab), `Float Tab in the ${panel} tab's menu`);
    await ui.waitForNone(POPUP, "the tab menu");
}

function viewportText(viewport: SmokeViewport | undefined): string {
    if (viewport === undefined) return "no such view";
    return `${viewport.drawnPixels} drawn pixels in ${viewport.floating ? "a floating" : "the main"} window`;
}

function fillsView(fit: ViewportFit | null): fit is ViewportFit {
    return fit !== null && fit.viewportWidth > 0 && fit.viewportHeight > 0
        && fit.canvasWidth >= fit.viewportWidth * MIN_CANVAS_FILL && fit.canvasHeight >= fit.viewportHeight * MIN_CANVAS_FILL
        && fit.canvasWidth <= fit.viewportWidth + CANVAS_FIT_TOLERANCE_PX && fit.canvasHeight <= fit.viewportHeight + CANVAS_FIT_TOLERANCE_PX;
}

async function waitForRenderedCanvasFit(page: SmokeUi, host: SmokeHost, id: string, description: string): Promise<void> {
    let fit: ViewportFit | null = null;
    await page.waitFor(description, async () => {
        await host.viewports();
        fit = await page.read<ViewportFit | null>(viewportFitScript(id));
        return fillsView(fit);
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${fitText(fit)}`));
}

export async function waitForCanvasFill(page: SmokeUi, id: string, description: string, grewFrom?: ViewportFit | null): Promise<ViewportFit> {
    let fit: ViewportFit | null = null;
    const grown = (seen: ViewportFit): boolean => grewFrom === undefined || grewFrom === null || seen.viewportWidth > grewFrom.viewportWidth;
    await page.waitFor(description, async () => {
        fit = await page.read<ViewportFit | null>(viewportFitScript(id));
        return fillsView(fit) && grown(fit);
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${fitText(fit)}${grewFrom === undefined ? "" : `, before ${fitText(grewFrom)}`}`));
    return fit!;
}

export async function waitForViewportDrawing(page: SmokeUi, host: SmokeHost, id: string, floating: boolean, description: string, timeoutMs: number = VIEWPORT_DRAW_TIMEOUT_MS): Promise<SmokeViewport> {
    await waitForCanvasFill(page, id, `the ${id} canvas to fill its view before checking that ${description}`);
    let seen: SmokeViewport | undefined;
    await page.waitFor(description, async () => {
        seen = (await host.viewports()).find(viewport => viewport.id === id);
        return seen !== undefined && seen.floating === floating && seen.drawnPixels >= MIN_VIEWPORT_DRAWN_PIXELS;
    }, timeoutMs).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${viewportText(seen)}`));
    return seen!;
}

export async function viewDraws(page: SmokeUi, host: SmokeHost, id: string, floating: boolean): Promise<boolean> {
    const place = floating ? "its floating window" : "the main window";
    return await waitForViewportDrawing(page, host, id, floating, `the ${id} view draws in ${place}`, BASELINE_DRAW_TIMEOUT_MS).then(() => true, () => false);
}

export async function drawsInMainWindow(ui: SmokeUi, host: SmokeHost, id: string): Promise<boolean> {
    return await viewDraws(ui, host, id, false);
}

export function fitText(fit: ViewportFit | null): string {
    if (fit === null) return "no shown canvas";
    return `a ${Math.round(fit.canvasWidth)}x${Math.round(fit.canvasHeight)} canvas in a ${Math.round(fit.viewportWidth)}x${Math.round(fit.viewportHeight)} view`;
}

async function pickedFramedEntity(ui: SmokeUi, host: SmokeHost, scene: ScenePickView, template: TemplateCommand): Promise<boolean> {
    if (!await menuCommandEnabled(ui, "edit", COMMANDS.frameSelected)) {
        await closeMenus(ui);
        return false;
    }
    await ui.click(popupCommand(COMMANDS.frameSelected), "Frame Selected");
    await ui.waitForNone(POPUP, "the edit menu");
    await ui.read<boolean>(SETTLE_SCRIPT);
    await waitForRenderedCanvasFit(scene.page, host, scene.view, `the ${scene.view} canvas to fit its view before picking in it`);
    await scene.page.click(scene.overlay, "the centre of the Scene view", TOGGLE_MODIFIERS);
    const changed = async (): Promise<boolean> => await ui.visibleCount(SELECTED_ENTITY_ROWS) !== 1;
    return await ui.waitFor(`a Ctrl+click on the framed ${template.name} to change the selection`, changed, PICK_TIMEOUT_MS).then(() => true, () => false);
}

async function pickableTemplates(scene: ScenePickView): Promise<readonly TemplateCommand[]> {
    const seen: {camera: string | null} = {camera: null};
    await scene.page.waitFor("the Scene view to report its camera before picking", async () => (seen.camera = await scene.page.attribute(scene.overlay, SCENE_CAMERA_HOOK)) !== null);
    return seen.camera?.startsWith(ORTHOGRAPHIC_CAMERA_PREFIX) === true ? ORTHOGRAPHIC_PICKABLE_TEMPLATES : PICKABLE_TEMPLATES;
}

export async function createPickedEntity(ui: SmokeUi, host: SmokeHost, scene: ScenePickView): Promise<CreatedEntity> {
    const rotate = toolbarCommand(COMMANDS.rotateTool);
    await ui.click(rotate, "the Rotate tool");
    await ui.waitForAttribute(rotate, ARIA_PRESSED, TRUE_TEXT, "the Rotate tool");
    const tried: string[] = [];
    try {
        for (const template of await pickableTemplates(scene)) {
            const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
            if (!await menuCommandEnabled(ui, "entity", template.command)) {
                await closeMenus(ui);
                continue;
            }
            await createFromTemplate(ui, template, rowsBefore);
            if (await pickedFramedEntity(ui, host, scene, template)) return {template, rowsBefore};
            tried.push(template.name);            await undoCreationFromMenu(ui, rowsBefore);
        }
        return ui.fail(tried.length === 0 ? "this game offers no entity template to pick in the Scene view" : `a Ctrl+click in the Scene view picked no framed ${tried.join(" or ")}`);
    } finally {
        await ui.click(toolbarCommand(COMMANDS.moveTool), "the Move tool").catch(() => undefined);
    }
}

export async function waitForSceneFrames(page: SmokeUi, after: number, description: string): Promise<number> {
    const seen: {frames: number | null} = {frames: null};
    await page.waitFor(description, async () => {
        seen.frames = await page.read<number | null>(FLOATING_SCENE_FRAMES_SCRIPT);
        return seen.frames !== null && seen.frames > after;
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${String(seen.frames)} presented frames, wanted more than ${after}`));
    return seen.frames ?? after;
}

export async function waitForVisibility(page: SmokeUi, state: DocumentVisibilityState, description: string): Promise<void> {
    await page.waitFor(description, async () => await page.read<string>(VISIBILITY_STATE_SCRIPT) === state);
}

export async function showOffscreen(page: SmokeUi, floating: SmokeWindowPage, description: string): Promise<void> {
    floating.setBounds(OFFSCREEN_FLOATING_BOUNDS);
    floating.showInactive();
    await waitForVisibility(page, VISIBLE_DOCUMENT, `${description} shown off-screen to have a visible document`);
}

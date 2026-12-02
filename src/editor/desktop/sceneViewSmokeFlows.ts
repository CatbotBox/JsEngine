import {
    DOCK_STACK_HOOK,
    DOCK_TAB_CLOSE_HOOK,
    hookSelector,
    SCENE_BOUNDS_HOOK,
    SCENE_CAMERA_HOOK,
    SCENE_FRAMES_HOOK,
    SCENE_INFO_SOURCE_HOOK,
    SCENE_OVERLAY_HOOK,
    SCENE_VIEWS_HOOK,
} from "../project/editorUiHooks";
import type {SceneInfoSource} from "../project/editorUiHooks";
import {FIRST_SCENE_VIEW} from "../project/dockPanelIds";
import type {DockPanelId, SceneViewId} from "../project/dockPanelIds";
import type {SmokeFlow, SmokeHost, SmokeViewport} from "./smokeFlows";
import type {SmokeElementPoint, SmokeUi} from "./smokeUi";
import {
    ARIA_PRESSED,
    ARIA_SELECTED,
    closeMenus,
    COMMANDS,
    createFromTemplate,
    dockPanel,
    dockTab,
    ENTITY_ROWS,
    menuCommandEnabled,
    pauseScript,
    POPUP,
    popupCommand,
    popupSubmenu,
    PROJECT_BUDGET_MS,
    PROJECT_OPEN_TIMEOUT_MS,
    READY_STATE,
    ROTATED_TEMPLATE,
    runFromMenu,
    setPlaying,
    SPRITE_TEMPLATE,
    toolbarCommand,
    TRUE_TEXT,
    waitForPageState,
} from "./editorSmokeSteps";
import type {TemplateCommand} from "./editorSmokeSteps";
import {
    ADD_TAB_SUBMENU,
    createPickedEntity,
    DOCK_STACK,
    drawsInMainWindow,
    floatFromTabMenu,
    FLOATING_DOCK,
    FLOATING_SCENE_OVERLAY,
    GAME_VIEW_ID,
    inSameStack,
    NO_FRAMES,
    noFloatingWindows,
    onlyFloatingWindow,
    RESUMED_FRAMES,
    showOffscreen,
    SPLIT_DROP_POINT,
    undoCreationFromMenu,
    viewDraws,
    waitForCanvasFill,
    waitForSceneFrames,
    waitForViewportDrawing,
} from "./viewportSmokeSteps";
import type {CreatedEntity} from "./viewportSmokeSteps";

const SECOND_SCENE_VIEW: SceneViewId = "scene:2";
const PAN_DRAG_END: SmokeElementPoint = {x: 0.7, y: 0.65};
const CAMERA_STORE_SETTLE_MS = 600;

async function waitForScenePresenting(floatingUi: SmokeUi, description: string): Promise<number> {
    const first = await waitForSceneFrames(floatingUi, NO_FRAMES, `${description} to report presented frames`);
    return await waitForSceneFrames(floatingUi, first + RESUMED_FRAMES, `${description} to keep presenting frames`);
}

function sceneOverlay(view: SceneViewId): string {
    return hookSelector(SCENE_OVERLAY_HOOK, view);
}

function sceneAttributeScript(view: SceneViewId, attribute: string): string {
    return `document.querySelector(${JSON.stringify(sceneOverlay(view))})?.getAttribute(${JSON.stringify(attribute)}) ?? null`;
}

function stackOfTabScript(panel: DockPanelId): string {
    return `document.querySelector(${JSON.stringify(dockTab(panel))})?.closest(${JSON.stringify(DOCK_STACK)})?.getAttribute(${JSON.stringify(DOCK_STACK_HOOK)}) ?? null`;
}

async function sceneCamera(page: SmokeUi, view: SceneViewId, description: string): Promise<string> {
    const seen: {camera: string | null} = {camera: null};
    await page.waitFor(`${description} to report its camera`, async () => (seen.camera = await page.read<string | null>(sceneAttributeScript(view, SCENE_CAMERA_HOOK))) !== null);
    return seen.camera ?? "";
}

async function waitForSceneCamera(page: SmokeUi, view: SceneViewId, wanted: string, description: string): Promise<void> {
    let camera: string | null = null;
    await page.waitFor(description, async () => (camera = await page.read<string | null>(sceneAttributeScript(view, SCENE_CAMERA_HOOK))) === wanted)
        .catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${String(camera)}, wanted ${wanted}`));
}

async function capturedView(host: SmokeHost, view: string): Promise<SmokeViewport | undefined> {
    return (await host.viewports()).find(viewport => viewport.id === view);
}

async function redrawnView(ui: SmokeUi, host: SmokeHost, before: SmokeViewport): Promise<SmokeViewport> {
    const seen: {view: SmokeViewport | undefined} = {view: undefined};
    await ui.waitFor(`the ${before.id} view to draw a different image`, async () => {
        seen.view = await capturedView(host, before.id);
        return seen.view !== undefined && seen.view.drawnPixels > 0 && seen.view.pixelHash !== before.pixelHash;
    });
    return seen.view ?? before;
}

async function addSecondSceneView(ui: SmokeUi): Promise<void> {
    await ui.rightClick(dockTab(FIRST_SCENE_VIEW), "the Scene tab");
    await ui.click(popupSubmenu(ADD_TAB_SUBMENU), "the Add Tab submenu");
    await ui.click(popupCommand(COMMANDS.addTab), "Scene in the Add Tab submenu");
    await ui.waitForNone(POPUP, "the tab menu");
    await ui.waitForAttribute(dockTab(SECOND_SCENE_VIEW), ARIA_SELECTED, TRUE_TEXT, "the second Scene view's tab");
    const stack = await ui.read<string | null>(stackOfTabScript(SECOND_SCENE_VIEW));
    ui.expect(stack !== null, "the second Scene view's tab is in no stack");
    await ui.drag(dockTab(SECOND_SCENE_VIEW), hookSelector(DOCK_STACK_HOOK, stack!), "dragging the second Scene view's tab to the right edge of its stack", SPLIT_DROP_POINT);
    await ui.waitFor("the two Scene views to split their stack", async () => !await inSameStack(ui, FIRST_SCENE_VIEW, SECOND_SCENE_VIEW));
    await ui.waitForVisible(dockPanel(FIRST_SCENE_VIEW), "the first Scene view beside the second");
    await ui.waitForVisible(dockPanel(SECOND_SCENE_VIEW), "the second Scene view beside the first");
}

async function panSceneView(ui: SmokeUi, view: SceneViewId): Promise<void> {
    const hand = toolbarCommand(COMMANDS.handTool);
    await ui.click(hand, "the Hand tool");
    await ui.waitForAttribute(hand, ARIA_PRESSED, TRUE_TEXT, "the Hand tool");
    try {
        await ui.drag(sceneOverlay(view), sceneOverlay(view), `panning the ${view} Scene view`, PAN_DRAG_END);
    } finally {
        await ui.click(toolbarCommand(COMMANDS.moveTool), "the Move tool");
    }
}

async function multipleSceneViewsFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    await noFloatingWindows(ui, host, "every floating window to have closed before a second Scene view opens");
    const sceneDraws = await drawsInMainWindow(ui, host, FIRST_SCENE_VIEW);
    await addSecondSceneView(ui);
    const firstCamera = await sceneCamera(ui, FIRST_SCENE_VIEW, "the first Scene view");
    const secondStart = await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view");
    const before = sceneDraws ? await waitForViewportDrawing(ui, host, SECOND_SCENE_VIEW, false, "the second Scene view to draw beside the first") : undefined;
    await panSceneView(ui, SECOND_SCENE_VIEW);
    await ui.waitFor("the panned second Scene view to report a camera of its own", async () => await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view") !== secondStart);
    await waitForSceneCamera(ui, FIRST_SCENE_VIEW, firstCamera, "the first Scene view to keep its camera while the second pans");
    if (before !== undefined) {
        const panned = await redrawnView(ui, host, before);
        const first = await capturedView(host, FIRST_SCENE_VIEW);
        ui.expect(first !== undefined && first.drawnPixels > 0 && first.pixelHash !== panned.pixelHash, "the two Scene views drew the same image");
        note(`Scene ${first?.drawnPixels ?? 0} and Scene (2) ${panned.drawnPixels} drawn pixels after panning Scene (2), and their images differ`);
    } else {
        note("the Scene view draws nothing of the open scene (Scene views draw no UI), so the two views' images were not compared");
    }
    const created = await createPickedEntity(ui, host, {page: ui, overlay: sceneOverlay(SECOND_SCENE_VIEW), view: SECOND_SCENE_VIEW});
    await waitForSceneCamera(ui, FIRST_SCENE_VIEW, firstCamera, "Frame Selected in the second Scene view to leave the first view's camera alone");
    note(`a Ctrl+click in Scene (2) picked the ${created.template.name} it framed, and the first view kept its camera`);
    await undoCreationFromMenu(ui, created.rowsBefore);
    const framed = await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view");
    await panSceneView(ui, SECOND_SCENE_VIEW);
    await ui.waitFor("the second Scene view to pan away from where it framed", async () => await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view") !== framed);
    const secondCamera = await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view");
    ui.expect(secondCamera !== firstCamera, `the two Scene views share the camera ${secondCamera}`);
    await floatFromTabMenu(ui, SECOND_SCENE_VIEW);
    const floating = await onlyFloatingWindow(ui, host, "the second Scene view's window");
    const floatingUi = ui.onPage(floating);
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel(SECOND_SCENE_VIEW)}`, "the second Scene view in its floating window");
    await waitForCanvasFill(ui, GAME_VIEW_ID, "the Game canvas to refit the space the second Scene view left");
    await waitForScenePresenting(floatingUi, "the floated second Scene view");
    const floatingDraws = sceneDraws && await viewDraws(floatingUi, host, SECOND_SCENE_VIEW, true);
    await waitForSceneCamera(floatingUi, SECOND_SCENE_VIEW, secondCamera, "the floated second Scene view to keep its camera");
    await ui.read<boolean>(pauseScript(CAMERA_STORE_SETTLE_MS));
    await host.reloadPage();
    await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
    const restored = await onlyFloatingWindow(ui, host, "the second Scene view's window reopened after a reload", floating);
    const restoredUi = ui.onPage(restored);
    await restoredUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel(SECOND_SCENE_VIEW)}`, "the second Scene view in the reopened floating window");
    await waitForSceneCamera(restoredUi, SECOND_SCENE_VIEW, secondCamera, "the second Scene view to come back with its camera after a reload");
    await waitForSceneCamera(ui, FIRST_SCENE_VIEW, firstCamera, "the first Scene view to come back with its camera after a reload");
    const restoredFrames = await waitForScenePresenting(restoredUi, "the restored second Scene view");
    if (floatingDraws) await waitForViewportDrawing(restoredUi, host, SECOND_SCENE_VIEW, true, "the restored second Scene view to draw");
    const restoredDrawing = floatingDraws ? "" : ` (it presented ${restoredFrames} frames; its camera sees nothing of the open scene in that window, so its pixels were not checked)`;
    note(`after a reload window ${restored.id} shows Scene (2) at ${secondCamera} and the main window's Scene at ${firstCamera}${restoredDrawing}`);
    await restoredUi.click(`${dockTab(SECOND_SCENE_VIEW)} ${hookSelector(DOCK_TAB_CLOSE_HOOK)}`, "the second Scene view's close button");
    await noFloatingWindows(ui, host, "the floating window to close with its only Scene view");
    await ui.waitForNone(dockTab(SECOND_SCENE_VIEW), "the second Scene view's tab after closing it");
    let views: string | null = null;
    await ui.waitFor("the world to report one Scene view once the second closed", async () => (views = await ui.read<string | null>(sceneAttributeScript(FIRST_SCENE_VIEW, SCENE_VIEWS_HOOK))) === FIRST_SCENE_VIEW)
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; it reports ${String(views)}`));
}

export const multipleSceneViewsFlow: SmokeFlow = {
    name: "multipleSceneViews",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await multipleSceneViewsFlowSteps(ui, host, note);
        } finally {
            await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};

const OVERLAY_TEMPLATES: readonly TemplateCommand[] = [SPRITE_TEMPLATE, ROTATED_TEMPLATE];
const FRAME_INFO_SOURCE: SceneInfoSource = "frame";
const ONE_SELECTED_BOUNDS = "1";
const PLAYING_OVERLAY_FRAMES = 10;
const FLOATING_SCENE_OVERLAY_SCRIPT = `(() => {
    const overlay = document.querySelector(${JSON.stringify(FLOATING_SCENE_OVERLAY)});
    if (overlay === null) return null;
    const frames = overlay.getAttribute(${JSON.stringify(SCENE_FRAMES_HOOK)});
    return {source: overlay.getAttribute(${JSON.stringify(SCENE_INFO_SOURCE_HOOK)}), bounds: overlay.getAttribute(${JSON.stringify(SCENE_BOUNDS_HOOK)}), frames: frames === null ? null : Number(frames)};
})()`;

interface SceneOverlayReport {
    readonly source: string | null;
    readonly bounds: string | null;
    readonly frames: number | null;
}

function overlayReportText(report: SceneOverlayReport | null): string {
    return report === null ? "no Scene overlay" : `info from a ${String(report.source)} with ${String(report.bounds)} bounds, frame ${String(report.frames)}`;
}

async function waitForFrameCarriedSelection(page: SmokeUi, after: number, description: string): Promise<SceneOverlayReport> {
    const seen: {report: SceneOverlayReport | null} = {report: null};
    await page.waitFor(description, async () => {
        const report = seen.report = await page.read<SceneOverlayReport | null>(FLOATING_SCENE_OVERLAY_SCRIPT);
        return report !== null && report.source === FRAME_INFO_SOURCE && report.bounds === ONE_SELECTED_BOUNDS && report.frames !== null && report.frames > after;
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${overlayReportText(seen.report)}`));
    return seen.report!;
}

async function createSelectedEntity(ui: SmokeUi): Promise<CreatedEntity> {
    for (const template of OVERLAY_TEMPLATES) {
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        if (!await menuCommandEnabled(ui, "entity", template.command)) {
            await closeMenus(ui);
            continue;
        }
        await createFromTemplate(ui, template, rowsBefore);
        return {template, rowsBefore};
    }
    return ui.fail("this game offers no entity template to select for the Scene overlay");
}

async function sceneOverlayFramesFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    await noFloatingWindows(ui, host, "every floating window to have closed before the Scene view floats");
    await floatFromTabMenu(ui, FIRST_SCENE_VIEW);
    const floating = await onlyFloatingWindow(ui, host, "the Scene view's window");
    const floatingUi = ui.onPage(floating);
    await showOffscreen(floatingUi, floating, "the floating Scene view's window");
    const created = await createSelectedEntity(ui);
    try {
        const editing = await waitForFrameCarriedSelection(floatingUi, NO_FRAMES, `the Scene overlay to take the selected ${created.template.name}'s bounds from the frames the Scene view presents`);
        await setPlaying(ui, true);
        const playing = await waitForFrameCarriedSelection(floatingUi, (editing.frames ?? NO_FRAMES) + PLAYING_OVERLAY_FRAMES, "the Scene overlay to keep taking the selection's bounds from each presented frame while the game plays");
        note(`editing, the overlay showed ${overlayReportText(editing)}; playing, ${overlayReportText(playing)}`);
    } finally {
        await setPlaying(ui, false);
        await undoCreationFromMenu(ui, created.rowsBefore);
    }
}

export const sceneOverlayFramesFlow: SmokeFlow = {
    name: "sceneOverlayFrames",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await sceneOverlayFramesFlowSteps(ui, host, note);
        } finally {
            await setPlaying(ui, false).catch(() => undefined);
            await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};

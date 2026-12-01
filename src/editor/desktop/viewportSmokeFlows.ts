import {DOCK_TAB_CLOSE_HOOK, hookSelector} from "../project/editorUiHooks";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import type {SmokeFlow, SmokeHost, SmokeViewport, SmokeWindowPage} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {
    COMMANDS,
    dockPanel,
    dockTab,
    GAME_VIEWPORT,
    PAGE_CLOCK_SCRIPT,
    PALETTE,
    PALETTE_CHORD,
    pauseScript,
    popupCommand,
    popupSubmenu,
    PROJECT_BUDGET_MS,
    PROJECT_OPEN_TIMEOUT_MS,
    READY_STATE,
    runFromMenu,
    setPlaying,
    waitForPageState,
} from "./editorSmokeSteps";
import {
    ADD_TAB_SUBMENU,
    boundsText,
    createPickedEntity,
    DOCK_STACK,
    drawsInMainWindow,
    fitText,
    floatFromTabMenu,
    FLOATING_DOCK,
    FLOATING_SCENE_FRAMES_SCRIPT,
    FLOATING_SCENE_OVERLAY,
    GAME_VIEW_ID,
    inSameStack,
    MAIN_DOCK,
    NO_FRAMES,
    noFloatingWindows,
    onlyFloatingWindow,
    RESUMED_FRAMES,
    showOffscreen,
    SPLIT_DROP_POINT,
    undoCreationFromMenu,
    viewportFitScript,
    VISIBLE_DOCUMENT,
    waitForCanvasFill,
    waitForSceneFrames,
    waitForViewportDrawing,
    waitForVisibility,
} from "./viewportSmokeSteps";
import type {ViewportFit} from "./viewportSmokeSteps";

interface GameInputProbe {
    readonly keyboard: boolean;
    readonly pointer: boolean;
    readonly commandChords: number;
}

const FLOATING_GAME_VIEWPORT = `${FLOATING_DOCK} ${GAME_VIEWPORT}`;
const FLOATING_GAME_CANVAS = `${FLOATING_GAME_VIEWPORT} canvas`;
const SCENE_VIEW_ID = "scene";
const GAME_KEY_CHORD = "ArrowRight";
const INPUT_PROBE_PROPERTY = "__smokeGameInput";
const INSTALL_INPUT_PROBE_SCRIPT = `(() => {
    const probe = window.${INPUT_PROBE_PROPERTY} = [];
    for (const type of ["keydown", "pointerdown"]) window.addEventListener(type, event => probe.push(event), {capture: true});
    return true;
})()`;
const INPUT_PROBE_SCRIPT = `(() => {
    const probe = window.${INPUT_PROBE_PROPERTY} ?? [];
    const viewport = document.querySelector(${JSON.stringify(GAME_VIEWPORT)});
    const reached = type => probe.some(event => event.type === type && event.defaultPrevented && viewport !== null && viewport.contains(event.target));
    return {keyboard: reached("keydown"), pointer: reached("pointerdown"), commandChords: probe.filter(event => event.type === "keydown" && event.ctrlKey).length};
})()`;

const LANDSCAPE_FLOATING_BOUNDS: DockBounds = {x: 40, y: 40, width: 1280, height: 720};
const HIDDEN_DOCUMENT: DocumentVisibilityState = "hidden";
const FRAME_RATE_SAMPLE_MS = 1000;
const MINIMIZED_HOLD_MS = 2000;
const MAX_FRAME_SHARE_WHILE_MINIMIZED = 0.5;
const MIN_FRAMES_TO_JUDGE = 20;

function drawnText(viewport: SmokeViewport | undefined): string {
    return viewport === undefined ? "not checked" : `${viewport.drawnPixels} drawn pixels`;
}

async function resizeFloatingGameView(floatingUi: SmokeUi, floating: SmokeWindowPage): Promise<ViewportFit> {
    const before = await floatingUi.read<ViewportFit | null>(viewportFitScript(GAME_VIEW_ID));
    floating.setBounds(LANDSCAPE_FLOATING_BOUNDS);
    return await waitForCanvasFill(floatingUi, GAME_VIEW_ID, "the Game canvas to refit its floating window once the window grew", before);
}

async function checkFloatingGameInput(ui: SmokeUi, floatingUi: SmokeUi): Promise<void> {
    await floatingUi.read<boolean>(INSTALL_INPUT_PROBE_SCRIPT);
    await floatingUi.click(FLOATING_GAME_VIEWPORT, "the floating Game view");
    await floatingUi.waitForFocus(FLOATING_GAME_CANVAS, "the floating Game view's canvas");
    await floatingUi.press(GAME_KEY_CHORD);
    await floatingUi.press(PALETTE_CHORD);
    let probe: GameInputProbe | undefined;
    await floatingUi.waitFor("the floating Game view's input listeners to take a click, a key and a command chord", async () => {
        probe = await floatingUi.read<GameInputProbe>(INPUT_PROBE_SCRIPT);
        return probe.keyboard && probe.pointer && probe.commandChords > 0;
    }).catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(probe ?? null)}`));
    ui.expect(!await floatingUi.isVisible(PALETTE) && !await ui.isVisible(PALETTE), "the command palette opened while the floating game canvas had focus");
}

async function pageClockMs(ui: SmokeUi): Promise<number> {
    return await ui.read<number>(PAGE_CLOCK_SCRIPT);
}

async function checkMinimizedSceneView(ui: SmokeUi, floatingUi: SmokeUi, floating: SmokeWindowPage): Promise<string> {
    await showOffscreen(floatingUi, floating, "the floating window");
    const first = await waitForSceneFrames(floatingUi, NO_FRAMES, "the floating Scene view to report presented frames");
    const firstAt = await pageClockMs(ui);
    await ui.read<boolean>(pauseScript(FRAME_RATE_SAMPLE_MS));
    const sampled = await waitForSceneFrames(floatingUi, first, "the floating Scene view to present more frames");
    const framesPerMs = (sampled - first) / Math.max(1, await pageClockMs(ui) - firstAt);
    floating.minimize();
    await waitForVisibility(floatingUi, HIDDEN_DOCUMENT, "the minimized floating window's document to be hidden");
    const hiddenAt = await pageClockMs(ui);
    await ui.read<boolean>(pauseScript(MINIMIZED_HOLD_MS));
    const held = await floatingUi.read<number | null>(FLOATING_SCENE_FRAMES_SCRIPT) ?? sampled;
    floating.showInactive();
    await waitForVisibility(floatingUi, VISIBLE_DOCUMENT, "the restored floating window's document to be visible");
    const resumed = await waitForSceneFrames(floatingUi, held, "the restored Scene view to report frames again");
    const hiddenMs = await pageClockMs(ui) - hiddenAt;
    const expected = framesPerMs * hiddenMs;
    const whileHidden = resumed - held;
    const judged = expected >= MIN_FRAMES_TO_JUDGE;
    if (judged) {
        ui.expect(whileHidden <= expected * MAX_FRAME_SHARE_WHILE_MINIMIZED,
            `the Scene view presented ${whileHidden} frames across ${Math.round(hiddenMs)} ms minimized, close to the ${Math.round(expected)} it presents shown`);
    }
    const again = await waitForSceneFrames(floatingUi, resumed + RESUMED_FRAMES, "the restored Scene view to keep presenting frames");
    const judgement = judged ? "" : ", too few to judge";
    return `minimized for ${Math.round(hiddenMs)} ms the floating Scene view presented ${whileHidden} frames (about ${Math.round(expected)} at its shown rate${judgement}); restored, it presented ${again - resumed} more`;
}

async function floatingViewportsFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    ui.expect(host.floatingWindows().length === 0, "a floating window was already open");
    const sceneDraws = await drawsInMainWindow(ui, host, SCENE_VIEW_ID);
    const gameDraws = await drawsInMainWindow(ui, host, GAME_VIEW_ID);
    if (!sceneDraws) note("the Scene view draws nothing of the open scene (Scene views draw no UI), so where the Scene view draws was not checked");
    if (!gameDraws) note("the Game view draws nothing outside play, so where it draws was checked only while playing");
    await floatFromTabMenu(ui, "game");
    const floating = await onlyFloatingWindow(ui, host, "the Game view's window");
    const floatingUi = ui.onPage(floating);
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("game")}`, "the Game view in its floating window");
    await ui.waitForNone(dockTab("game"), "the Game tab in the main window");
    const floated = gameDraws ? await waitForViewportDrawing(floatingUi, host, GAME_VIEW_ID, true, "the Game view to draw in its floating window") : undefined;
    const resized = await resizeFloatingGameView(floatingUi, floating);
    note(`the floating window grew to ${boundsText(floating.bounds())} and its Game view refitted to ${fitText(resized)}`);
    await setPlaying(ui, true);
    const playing = await waitForViewportDrawing(floatingUi, host, GAME_VIEW_ID, true, "the Game view to draw in its floating window while playing");
    await checkFloatingGameInput(ui, floatingUi);
    await setPlaying(ui, false);
    await ui.click(`${dockTab("scene")} ${hookSelector(DOCK_TAB_CLOSE_HOOK)}`, "the Scene tab's close button");
    await ui.waitForNone(dockTab("scene"), "the Scene tab after closing it");
    await floatingUi.rightClick(dockTab("game"), "the floating Game tab");
    await floatingUi.click(popupSubmenu(ADD_TAB_SUBMENU), "the Add Tab submenu");
    await floatingUi.click(popupCommand(COMMANDS.addTab), "Scene in the Add Tab submenu");
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("scene")}`, "the Scene view added to the floating window");
    await floatingUi.drag(dockTab("scene"), `${FLOATING_DOCK} ${DOCK_STACK}`, "dragging the Scene tab to the right edge of its stack", SPLIT_DROP_POINT);
    await floatingUi.waitFor("the Scene and Game views to split the floating window", async () => !await inSameStack(floatingUi, "scene", "game"));
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("game")}`, "the Game view beside the Scene view");
    await showOffscreen(floatingUi, floating, "the floating Scene and Game window");
    const created = await createPickedEntity(ui, host, {page: floatingUi, overlay: FLOATING_SCENE_OVERLAY, view: SCENE_VIEW_ID});
    const scene = sceneDraws ? await waitForViewportDrawing(floatingUi, host, SCENE_VIEW_ID, true, "the Scene view to draw in the floating window") : undefined;
    const game = gameDraws ? await waitForViewportDrawing(floatingUi, host, GAME_VIEW_ID, true, "the Game view to draw beside the Scene view") : undefined;
    note(`floating window ${floating.id}: Game ${drawnText(floated)} alone and ${playing.drawnPixels} drawn pixels while playing, then Scene ${drawnText(scene)} and Game ${drawnText(game)} split; a Ctrl+click there picked the framed ${created.template.name}`);
    note(await checkMinimizedSceneView(ui, floatingUi, floating));
    await floatingUi.rightClick(dockTab("scene"), "the floating Scene tab");
    await floatingUi.click(popupCommand(COMMANDS.dockTab), "Dock Tab in the floating Scene tab's menu");
    await ui.waitForVisible(`${MAIN_DOCK} ${dockPanel("scene")}`, "the Scene view docked in the main window");
    await floatingUi.rightClick(dockTab("game"), "the floating Game tab");
    await floatingUi.click(popupCommand(COMMANDS.dockTab), "Dock Tab in the floating Game tab's menu");
    await noFloatingWindows(ui, host, "the floating window to close once both views docked");
    const dockedScene = sceneDraws ? await waitForViewportDrawing(ui, host, SCENE_VIEW_ID, false, "the docked Scene view to draw in the main window") : undefined;
    const dockedGame = gameDraws ? await waitForViewportDrawing(ui, host, GAME_VIEW_ID, false, "the docked Game view to draw in the main window") : undefined;
    note(`docked back: Scene ${drawnText(dockedScene)} and Game ${drawnText(dockedGame)} in the main window`);
    await undoCreationFromMenu(ui, created.rowsBefore);
    await floatFromTabMenu(ui, "game");
    const beforeReload = await onlyFloatingWindow(ui, host, "the Game view's window, floated again");
    await host.reloadPage();
    await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
    const restored = await onlyFloatingWindow(ui, host, "the Game view's window reopened after a reload", beforeReload);
    const restoredUi = ui.onPage(restored);
    await restoredUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("game")}`, "the Game view in the reopened floating window");
    await setPlaying(ui, true);
    const restoredGame = await waitForViewportDrawing(restoredUi, host, GAME_VIEW_ID, true, "the restored floating Game view to draw while playing after a reload");
    await setPlaying(ui, false);
    note(`after a reload window ${restored.id} shows the Game view with ${restoredGame.drawnPixels} drawn pixels while playing`);
}

export const floatingViewportsFlow: SmokeFlow = {
    name: "floatingViewports",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await floatingViewportsFlowSteps(ui, host, note);
        } finally {
            await setPlaying(ui, false).catch(() => undefined);
            await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};

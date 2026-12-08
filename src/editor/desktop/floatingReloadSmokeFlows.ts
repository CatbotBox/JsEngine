import {CHOICE_HOOK, COMMAND_HOOK, hookSelector} from "../project/editorUiHooks";
import {GAME_TARGETS, gameTargetKey, sameGameTarget} from "../project/editorSettings";
import type {GameTarget} from "../project/editorSettings";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import type {SmokeFlow, SmokeHost, SmokeViewport, SmokeWindowPage} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {
    ARIA_PRESSED,
    COMMANDS,
    dockTab,
    POPUP,
    popupSubmenu,
    PROJECT_BUDGET_MS,
    runFromMenu,
    setPlaying,
    toolbarCommand,
    TRUE_TEXT,
} from "./editorSmokeSteps";
import {
    drawsInMainWindow,
    FLOATING_SCENE_FRAMES_SCRIPT,
    floatFromTabMenu,
    GAME_VIEW_ID,
    NO_FRAMES,
    noFloatingWindows,
    onlyFloatingWindow,
    showOffscreen,
    viewportFitScript,
    waitForCanvasFill,
    waitForSceneFrames,
    waitForViewportDrawing,
} from "./viewportSmokeSteps";
import type {ViewportFit} from "./viewportSmokeSteps";
import {floatingWindowShowing, hotReloadByTouchingCode, startRecordingStatus, waitForTargetSwitch} from "./reloadSmokeSteps";

interface FloatingViews {
    readonly scene: SmokeWindowPage;
    readonly sceneUi: SmokeUi;
    readonly game: SmokeWindowPage;
    readonly gameUi: SmokeUi;
    readonly sceneDraws: boolean;
}

const SCENE_VIEW_ID = "scene";
const GAME_TARGET_SCRIPT = "document.documentElement.dataset.gameTarget ?? null";
const GAME_TARGET_COMMAND = "game.target";
const GAME_TARGET_SUBMENU_PREFIX = "gameTarget.";
const SINGLE_BACKEND = 1;
const SAME_TARGET_RANK = 0;
const PREFERRED_SWITCH_BACKENDS: readonly string[] = ["pixels", "cells", "gpu"];
const OFFSCREEN_X = -20_000;
const OFFSCREEN_Y = -20_000;
const LARGE_WINDOW_BOUNDS: DockBounds = {x: OFFSCREEN_X, y: OFFSCREEN_Y, width: 820, height: 540};
const SMALL_WINDOW_BOUNDS: DockBounds = {x: OFFSCREEN_X, y: OFFSCREEN_Y, width: 640, height: 400};

function drawnText(viewport: SmokeViewport | undefined): string {
    return viewport === undefined ? "not checked" : `${viewport.drawnPixels} drawn pixels`;
}

async function floatSceneAndGame(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<FloatingViews> {
    await noFloatingWindows(ui, host, "every floating window to have closed before Scene and Game float");
    const sceneDraws = await drawsInMainWindow(ui, host, SCENE_VIEW_ID);
    if (!sceneDraws) note("the Scene view draws nothing of the open scene, so only its presented frames are checked");
    await floatFromTabMenu(ui, "scene");
    const scene = await onlyFloatingWindow(ui, host, "the Scene view's window");
    await floatFromTabMenu(ui, "game");
    const game = await floatingWindowShowing(ui, host, "game");
    ui.expect(game.id !== scene.id, "the Game view floated into the Scene view's window");
    const sceneUi = ui.onPage(scene), gameUi = ui.onPage(game);
    await ui.waitForNone(dockTab("scene"), "the Scene tab in the main window");
    await ui.waitForNone(dockTab("game"), "the Game tab in the main window");
    await showOffscreen(sceneUi, scene, "the floating Scene window");
    await showOffscreen(gameUi, game, "the floating Game window");
    return {scene, sceneUi, game, gameUi, sceneDraws};
}

async function waitForFreshSceneFrames(page: SmokeUi, description: string): Promise<number> {
    const before = await page.read<number | null>(FLOATING_SCENE_FRAMES_SCRIPT);
    let changed: number | null = before;
    await page.waitFor(`${description}: the presented frame count to move on from ${String(before)}`,
        async () => (changed = await page.read<number | null>(FLOATING_SCENE_FRAMES_SCRIPT)) !== before && changed !== null);
    return await waitForSceneFrames(page, changed ?? NO_FRAMES, `${description}: more frames after ${String(changed)}`);
}

async function resizedGameDraws(views: FloatingViews, host: SmokeHost, when: string): Promise<SmokeViewport> {
    const before = await views.gameUi.read<ViewportFit | null>(viewportFitScript(GAME_VIEW_ID));
    const large = views.game.bounds().width >= LARGE_WINDOW_BOUNDS.width;
    views.game.setBounds(large ? SMALL_WINDOW_BOUNDS : LARGE_WINDOW_BOUNDS);
    await views.gameUi.waitFor(`the floating Game view to follow its resized window ${when}`, async () => {
        const fit = await views.gameUi.read<ViewportFit | null>(viewportFitScript(GAME_VIEW_ID));
        return fit !== null && (before === null || fit.viewportWidth !== before.viewportWidth);
    });
    await waitForCanvasFill(views.gameUi, GAME_VIEW_ID, `the floating Game canvas to fill its resized view ${when}`);
    return await waitForViewportDrawing(views.gameUi, host, GAME_VIEW_ID, true, `the Game view to draw again in its resized floating window ${when}`);
}

async function requireFloatingViewsDraw(views: FloatingViews, host: SmokeHost, when: string): Promise<string> {
    const frames = await waitForFreshSceneFrames(views.sceneUi, `the floating Scene view ${when}`);
    const scene = views.sceneDraws ? await waitForViewportDrawing(views.sceneUi, host, SCENE_VIEW_ID, true, `the Scene view to draw in its floating window ${when}`) : undefined;
    const game = await resizedGameDraws(views, host, when);
    return `${when}: Scene ${drawnText(scene)} at ${frames} presented frames, Game ${drawnText(game)} after its window was resized`;
}

async function requireStillPlaying(ui: SmokeUi, when: string): Promise<void> {
    ui.expect(await ui.attribute(toolbarCommand(COMMANDS.play), ARIA_PRESSED) === TRUE_TEXT, `play mode ended ${when}`);
}

async function withFloatingSceneAndGame(ui: SmokeUi, host: SmokeHost, note: (text: string) => void, steps: (views: FloatingViews) => Promise<void>): Promise<void> {
    try {
        const views = await floatSceneAndGame(ui, host, note);
        await setPlaying(ui, true);
        note(await requireFloatingViewsDraw(views, host, "while playing before the change"));
        await steps(views);
    } finally {
        await setPlaying(ui, false).catch(() => undefined);
        await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        await noFloatingWindows(ui, host, "Reset Layout to close the floating windows").catch(() => undefined);
    }
}

export const floatingHotReloadFlow: SmokeFlow = {
    name: "floatingHotReload",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        await withFloatingSceneAndGame(ui, host, note, async views => {
            note(await hotReloadByTouchingCode(ui, host));
            await requireStillPlaying(ui, "with the hot reload");
            note(await requireFloatingViewsDraw(views, host, "after the hot reload"));
            await requireStillPlaying(ui, "after the hot reload");
        });
    },
};

function shownGameTarget(key: string | null): GameTarget | undefined {
    return GAME_TARGETS.find(known => gameTargetKey(known) === key);
}

function switchTargetFor(current: GameTarget): GameTarget {
    const rank = (gameTarget: GameTarget): number => (gameTarget.target === current.target ? SAME_TARGET_RANK : PREFERRED_SWITCH_BACKENDS.length) + PREFERRED_SWITCH_BACKENDS.indexOf(gameTarget.backend);
    return GAME_TARGETS.filter(known => !sameGameTarget(known, current)).sort((a, b) => rank(a) - rank(b))[0];
}

async function currentGameTarget(ui: SmokeUi): Promise<GameTarget> {
    const key = await ui.read<string | null>(GAME_TARGET_SCRIPT);
    return shownGameTarget(key) ?? ui.fail(`the editor shows no known game target (data-game-target is ${String(key)})`);
}

async function switchTargetFromGameTab(page: SmokeUi, gameTarget: GameTarget): Promise<void> {
    const choiceIndex = GAME_TARGETS.findIndex(known => sameGameTarget(known, gameTarget));
    const choice = `${POPUP} ${hookSelector(COMMAND_HOOK, GAME_TARGET_COMMAND)}${hookSelector(CHOICE_HOOK, choiceIndex)}`;
    await page.rightClick(dockTab("game"), "the Game tab");
    if (GAME_TARGETS.filter(known => known.target === gameTarget.target).length > SINGLE_BACKEND) {
        await page.click(popupSubmenu(`${GAME_TARGET_SUBMENU_PREFIX}${gameTarget.target}`), `the ${gameTarget.target} submenu of the Game tab's menu`);
    }
    await page.click(choice, `${gameTargetKey(gameTarget)} in the Game tab's menu`);
    await page.waitForNone(POPUP, "the Game tab's menu");
}

async function switchTargetWhileFloating(ui: SmokeUi, views: FloatingViews, host: SmokeHost, gameTarget: GameTarget): Promise<string> {
    const key = gameTargetKey(gameTarget);
    await startRecordingStatus(ui);
    await switchTargetFromGameTab(views.gameUi, gameTarget);
    const switched = await waitForTargetSwitch(ui, `the switch to ${key}`);
    await ui.waitFor(`the editor to show ${key} as its target`, async () => sameGameTarget(await currentGameTarget(ui), gameTarget));
    await requireStillPlaying(ui, `with the switch to ${key}`);
    const drawn = await requireFloatingViewsDraw(views, host, `after the switch to ${key}`);
    return `${switched}; ${drawn}`;
}

async function restoreGameTarget(ui: SmokeUi, original: GameTarget): Promise<void> {
    if (sameGameTarget(await currentGameTarget(ui), original)) return;
    await startRecordingStatus(ui);
    await switchTargetFromGameTab(ui, original);
    await waitForTargetSwitch(ui, `the switch back to ${gameTargetKey(original)}`);
}

export const floatingTargetSwitchFlow: SmokeFlow = {
    name: "floatingTargetSwitch",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        const original = await currentGameTarget(ui);
        try {
            await withFloatingSceneAndGame(ui, host, note, async views => {
                note(await switchTargetWhileFloating(ui, views, host, switchTargetFor(original)));
                note(await switchTargetWhileFloating(ui, views, host, original));
            });
        } finally {
            await restoreGameTarget(ui, original).catch(() => undefined);
        }
    },
};

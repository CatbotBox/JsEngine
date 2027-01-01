import {App} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {ScreenSafeArea} from "../../../src/engine/rendering";
import type {CoveredScreenEdges} from "../../../src/engine/rendering";
import {UiRect} from "../../../src/engine/ui";
import {MemoryPixelPresenter} from "../../../src/backends/pixels";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {SwarmPhase} from "../../../demo/swarm/generated/resources";
import {pendingWorkSettled} from "../demoFrameHashScripts";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../demoProjects";
import {projectPlatform, SwarmDriver} from "./driver";
import {KEEP_LAST_FRAME, NO_KEYS, SAFE_LIVES, SETTLE_FRAMES} from "./testConstants";

export const EDITOR_PANEL: PixelPresenterSize = {widthPx: 494, heightPx: 550};
export const SMALL_WINDOW: PixelPresenterSize = {widthPx: 620, heightPx: 560};
export const DESKTOP: PixelPresenterSize = {widthPx: 1280, heightPx: 720};
export const UPRIGHT_PHONE: PixelPresenterSize = {widthPx: 390, heightPx: 844};
export const SHORT_PHONE_ABOVE_TOUCH_CONTROLS: PixelPresenterSize = {widthPx: 360, heightPx: 402};
export const PHONE_BETWEEN_TOUCH_CONTROLS: PixelPresenterSize = {widthPx: 570, heightPx: 390};
export const WIDE_SMALL_WINDOW: PixelPresenterSize = {widthPx: 700, heightPx: 420};

export const LONG_PHONE: PixelPresenterSize = {widthPx: 844, heightPx: 390};
export const LONG_PHONE_COVERED_EDGES: CoveredScreenEdges = {left: 59 / 844, top: 0, right: 59 / 844, bottom: 21 / 390};

export interface SwarmRun {
    readonly label: string;
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
}

export interface SwarmWindowRun extends SwarmRun {
    readonly presenter: MemoryPixelPresenter;
}

async function playingRun(label: string, world: DebugWorld, afterStep: () => void): Promise<SwarmRun> {
    const driver = new SwarmDriver(world, afterStep), state = driver.state;
    driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    driver.runUntil(() => state.phase === SwarmPhase.Playing, () => driver.hold(NO_KEYS));
    state.lives = SAFE_LIVES;
    return {label, world, driver};
}

export async function runInWindow(size: PixelPresenterSize, store: MemorySaveDataStore = new MemorySaveDataStore()): Promise<SwarmWindowRun> {
    const presenter = new MemoryPixelPresenter(size), world = new App({platform: projectPlatform()}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const run = await playingRun(`${size.widthPx}x${size.heightPx} px`, world, () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME));
    return {...run, presenter};
}

export async function runWithCoveredEdges(size: PixelPresenterSize, covered: CoveredScreenEdges): Promise<SwarmWindowRun> {
    const run = await runInWindow(size);
    run.world.resources.getOrCreate(ScreenSafeArea).cover(covered);
    run.driver.step(SETTLE_FRAMES);
    return {...run, label: `${run.label} with covered edges`};
}

export async function runInTerminal(size: {columns: number, rows: number}): Promise<SwarmRun> {
    const terminal = new MemoryTerminal(size), world = new App({platform: projectPlatform()}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    return playingRun(`${size.columns}x${size.rows} cells`, world, () => terminal.clear());
}

export function rectOf(world: DebugWorld, node: Entity): UiRect {
    return world.entityManager.getComponent<UiRect>(node, UiRect)!;
}

import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../../src/engine/rendering";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {MemoryPixelPresenter, PixelRenderSettings, RGBA_BYTES_PER_PIXEL} from "../../../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../../../src/backends/pixels";
import {GpuCanvasPixelPresenter, GpuDeviceResource, GpuFrame, installGpuBackend} from "../../../src/backends/gpu";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../../../src/backends/gpu/testing";
import {TerminalScreen} from "../../support/terminalScreen";
import {startPixelsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TanksConfig, TanksPhase} from "../../../demo/tanks/generated/config";
import {generatedGpuPasses, generatedGpuSystems} from "../../../demo/tanks/generated/systems.gpu";
import {generatedGpuSchemas} from "../../../demo/tanks/generated/schemas.gpu";
import {tankTintOf} from "../../../demo/tanks/scripts/look/playerTints";
import {pixelsPerUnitFittingView} from "../../../demo/tanks/scripts/viewFit";
import {TanksGpuFitSystem} from "../../../demo/tanks/backend/gpu/tanksGpuFitSystem";
import {TanksPixelsFitSystem} from "../../../demo/tanks/backend/pixels/tanksPixelsFitSystem";

const WIDTH_LIMITED_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const HEIGHT_LIMITED_SIZE: PixelPresenterSize = {widthPx: 1280, heightPx: 720};
const PRESENTER_SIZES: readonly PixelPresenterSize[] = [WIDTH_LIMITED_SIZE, HEIGHT_LIMITED_SIZE];
const UNUSED_TERMINAL_SIZE = {columns: 1, rows: 1};
const KEEP_LAST_FRAME = 1;
const FRAMES_PER_SECOND = 60;
const SETTLE_FRAMES = 5;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const STAGE_INTRO_FRAMES = 150;
const GPU_FRAMES = 10;
const BACKGROUND_RGB = 0x000000;
const HALF = 0.5;
const ONE_MORE_PIXEL_PER_UNIT = 1;
const MIN_TITLE_PANEL_SHARE = 0.2;
const MIN_PAUSE_PANEL_GROWTH_SHARE = 0.2;
const MIN_HUD_PANEL_SHARE = 0.4;
const NONE = 0;
const DARKEST_PANEL_RGB = 0x0c1015;
const LIGHTEST_PANEL_RGB = 0x2e3740;
const MIN_PANEL_BLUENESS = 7;
const MIN_TINT_BRIGHTNESS = 96;
const MIN_TINT_SATURATION = 24;
const MIN_TINT_LIKENESS = 0.99;
const TANK_REACH_UNITS = 2;
const GPU_CANVAS_FORMAT: GPUTextureFormat = "bgra8unorm";

interface PixelRect {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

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

const errors: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

function sizeLabel(size: PixelPresenterSize): string {
    return `${size.widthPx}x${size.heightPx}`;
}

function areaOf(rect: PixelRect): number {
    return (rect.right - rect.left) * (rect.bottom - rect.top);
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function pixelsMatching(frame: PixelFrame, rect: PixelRect, matches: (rgb: number) => boolean): number {
    let count = 0;
    for (let y = rect.top; y < rect.bottom; y++) for (let x = rect.left; x < rect.right; x++) if (matches(rgbAt(frame, x, y))) count++;
    return count;
}

function pixelsOf(frame: PixelFrame, rect: PixelRect, rgb: number): number {
    return pixelsMatching(frame, rect, candidate => candidate === rgb);
}

function channelsOf(rgb: number): readonly [red: number, green: number, blue: number] {
    return [(rgb >> RED_SHIFT) & CHANNEL_MASK, (rgb >> GREEN_SHIFT) & CHANNEL_MASK, rgb & CHANNEL_MASK];
}

function isPanelShade(rgb: number): boolean {
    const shade = channelsOf(rgb), darkest = channelsOf(DARKEST_PANEL_RGB), lightest = channelsOf(LIGHTEST_PANEL_RGB), [red, , blue] = shade;
    return shade.every((channel, i) => channel >= darkest[i] && channel <= lightest[i]) && blue - red >= MIN_PANEL_BLUENESS;
}

function isShadeOf(rgb: number, tint: number): boolean {
    const shade = channelsOf(rgb), full = channelsOf(tint), brightest = Math.max(...shade);
    if (brightest < MIN_TINT_BRIGHTNESS || brightest - Math.min(...shade) < MIN_TINT_SATURATION) return false;
    const product = shade.reduce((sum, channel, i) => sum + channel * full[i], NONE);
    return product / (Math.hypot(...shade) * Math.hypot(...full)) >= MIN_TINT_LIKENESS;
}

function rectAround(view: PixelRect, xUnits: number, yUnits: number, pixelsPerUnit: number): PixelRect {
    const x = Math.round((view.left + view.right) * HALF + xUnits * pixelsPerUnit), y = Math.round((view.top + view.bottom) * HALF + yUnits * pixelsPerUnit), reach = TANK_REACH_UNITS * pixelsPerUnit;
    return {left: Math.max(view.left, x - reach), top: Math.max(view.top, y - reach), right: Math.min(view.right, x + reach), bottom: Math.min(view.bottom, y + reach)};
}

function covers(outer: PixelRect, inner: PixelRect): boolean {
    return outer.left <= inner.left && outer.top <= inner.top && outer.right >= inner.right && outer.bottom >= inner.bottom;
}

function paintedBounds(frame: PixelFrame): PixelRect {
    let left = frame.widthPx, top = frame.heightPx, right = NONE, bottom = NONE;
    for (let y = 0; y < frame.heightPx; y++) {
        for (let x = 0; x < frame.widthPx; x++) {
            if (rgbAt(frame, x, y) === BACKGROUND_RGB) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x + 1);
            bottom = Math.max(bottom, y + 1);
        }
    }
    return {left, top, right, bottom};
}

function rectText(rect: PixelRect): string {
    return `${rect.left},${rect.top}..${rect.right},${rect.bottom}`;
}

function fittedViewRect(config: TanksConfig, size: PixelPresenterSize, pixelsPerUnit: number): PixelRect {
    const width = config.viewWidthUnits * pixelsPerUnit, height = config.viewHeightUnits * pixelsPerUnit;
    const left = Math.floor((size.widthPx - width) * HALF), top = Math.floor((size.heightPx - height) * HALF);
    return {left, top, right: left + width, bottom: top + height};
}

function fitsView(config: TanksConfig, size: PixelPresenterSize, pixelsPerUnit: number): boolean {
    return config.viewWidthUnits * pixelsPerUnit <= size.widthPx && config.viewHeightUnits * pixelsPerUnit <= size.heightPx;
}

function expectedPixelsPerUnit(config: TanksConfig, size: PixelPresenterSize): number {
    return Math.floor(Math.min(size.widthPx / config.viewWidthUnits, size.heightPx / config.viewHeightUnits));
}

function checkFitMath(config: TanksConfig, size: PixelPresenterSize, pixelsPerUnit: number, backend: string): void {
    const expected = expectedPixelsPerUnit(config, size);
    expect(pixelsPerUnit === expected && pixelsPerUnitFittingView(config, size.widthPx, size.heightPx) === expected
        && fitsView(config, size, pixelsPerUnit) && !fitsView(config, size, pixelsPerUnit + ONE_MORE_PIXEL_PER_UNIT),
    `${backend} ${sizeLabel(size)}: the fit picks ${pixelsPerUnit} px per unit, the largest whole scale whose ${config.viewWidthUnits}x${config.viewHeightUnits} unit view fits`);
}

async function startOnPixels(size: PixelPresenterSize): Promise<{world: DebugWorld, presenter: MemoryPixelPresenter, driver: TanksDriver}> {
    const presenter = new MemoryPixelPresenter(size);
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    await insertSaveData(world);
    await startPixelsDemo(world, presenter, TANKS_PROJECT);
    const terminal = new MemoryTerminal(UNUSED_TERMINAL_SIZE), screen = new TerminalScreen(UNUSED_TERMINAL_SIZE.columns, UNUSED_TERMINAL_SIZE.rows);
    const driver = new TanksDriver(world, terminal, screen, () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME));
    return {world, presenter, driver};
}

async function checkPixels(size: PixelPresenterSize): Promise<void> {
    const label = `pixels ${sizeLabel(size)}`;
    log(`--- Tanks on ${label}`);
    const {world, presenter, driver} = await startOnPixels(size);
    const config = driver.config, hud = config.hud;
    await driver.step(SETTLE_FRAMES);

    const title = presenter.lastFrame!, titleView = paintedBounds(title);
    expect(title.widthPx === size.widthPx && title.heightPx === size.heightPx, `${label}: the frame has the presenter's size`);
    const titlePanel = pixelsMatching(title, titleView, isPanelShade), titleText = pixelsOf(title, titleView, hud.textRgb);
    expect(driver.state.phase === TanksPhase.Title && titlePanel >= MIN_TITLE_PANEL_SHARE * areaOf(titleView) && titleText > NONE,
        `${label}: the title panel renders over the attract arena (${titlePanel} panel px, ${titleText} text px)`);

    driver.tap(Key.Enter);
    const started = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    await driver.step(STAGE_INTRO_FRAMES);
    const playing = presenter.lastFrame!, pixelsPerUnit = world.resources.get(PixelRenderSettings).pixelsPerScreenUnitX;
    expect(started && world.tryGetSystem(TanksPixelsFitSystem) !== undefined && playing.pixelsPerScreenUnitX === pixelsPerUnit, `${label}: PLAY starts the run with the pixels fit system scaling the frame`);
    checkFitMath(config, size, pixelsPerUnit, "pixels");
    const view = fittedViewRect(config, size, pixelsPerUnit), painted = paintedBounds(playing);
    expect(covers(painted, view), `${label}: the arena, HUD and surroundings paint the whole fitted, centred view (${rectText(painted)} around ${rectText(view)})`);

    const bandPx = playing.pixelsPerScreenUnitY;
    const topBand = {...view, bottom: view.top + bandPx}, bottomBand = {...view, top: view.bottom - bandPx};
    for (const [name, band] of [["top", topBand], ["bottom", bottomBand]] as const) {
        const panel = pixelsMatching(playing, band, isPanelShade), text = pixelsMatching(playing, band, rgb => rgb === hud.textRgb || rgb === hud.dimTextRgb);
        expect(panel >= MIN_HUD_PANEL_SHARE * areaOf(band) && text > NONE, `${label}: the ${name} HUD band is drawn: panel shades with text over them (${panel} panel px, ${text} text px)`);
    }

    const tanks = driver.tanks(), shown = tanks.map(tank => pixelsMatching(playing, rectAround(view, tank.x, tank.y, pixelsPerUnit), rgb => isShadeOf(rgb, tankTintOf(config, tank.player, tank.botStyle))));
    expect(driver.ownTank() !== undefined && driver.bots().length > NONE && tanks.every(tank => tank.alive) && shown.every(pixels => pixels > NONE),
        `${label}: the player's tank and ${driver.bots().length} bots are drawn in shades of their tints where they stand (${shown.join(", ")} px)`);

    const playingPanel = pixelsMatching(playing, view, isPanelShade);
    driver.tap(Key.Escape);
    await driver.step(SETTLE_FRAMES);
    const paused = presenter.lastFrame!, pausedPanel = pixelsMatching(paused, view, isPanelShade), pausedText = pixelsOf(paused, view, hud.textRgb);
    expect(driver.state.paused && pausedPanel - playingPanel >= MIN_PAUSE_PANEL_GROWTH_SHARE * areaOf(view) && pausedText > NONE,
        `${label}: Esc opens the pause panel over the arena (${playingPanel} -> ${pausedPanel} panel px, ${pausedText} text px)`);
    world.stop();
}

function fakeGpu(): GpuDeviceResource {
    const device = new FakeGpuDevice(), canvas = new FakeCanvas();
    return new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, GPU_CANVAS_FORMAT), canvas, GPU_CANVAS_FORMAT));
}

async function checkGpuFit(size: PixelPresenterSize): Promise<void> {
    const label = `gpu ${sizeLabel(size)}`;
    log(`--- Tanks on a fake ${label} device`);
    let reportedPixelsPerUnit = NONE;
    const gpu = fakeGpu(), presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(size), gpu, pixelsPerUnitX => {
        reportedPixelsPerUnit = pixelsPerUnitX;
    });
    const platform = projectPlatform(), world = new App({platform}).createDebugWorld();
    await insertSaveData(world);
    installGpuBackend(world, gpu, presenter, generatedGpuPasses);
    await TANKS_PROJECT.startProject(world, {directory: TANKS_PROJECT.directory, backendSystems: generatedGpuSystems, hostSchemas: generatedGpuSchemas});
    const driver = new TanksDriver(world, new MemoryTerminal(UNUSED_TERMINAL_SIZE), new TerminalScreen(UNUSED_TERMINAL_SIZE.columns, UNUSED_TERMINAL_SIZE.rows));
    await driver.step(GPU_FRAMES);
    const pixelsPerUnit = world.resources.get(PixelRenderSettings).pixelsPerScreenUnitX;
    expect(world.tryGetSystem(TanksGpuFitSystem) !== undefined && world.tryGetSystem(TanksPixelsFitSystem) === undefined && reportedPixelsPerUnit === pixelsPerUnit,
        `${label}: the gpu fit system runs instead of the pixels one and the presented frames carry its scale (${reportedPixelsPerUnit} px per unit)`);
    checkFitMath(driver.config, size, pixelsPerUnit, "gpu");
    expect(platform.quitCount === NONE, `${label}: the game runs on the fake device without quitting`);
    world.stop();
}

async function main(): Promise<void> {
    for (const size of PRESENTER_SIZES) await checkPixels(size);
    for (const size of PRESENTER_SIZES) await checkGpuFit(size);
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks pixels integration failures`);
        process.exit(1);
    }
    log("tanks pixels integration test OK");
    process.exit(0);
}

void main();

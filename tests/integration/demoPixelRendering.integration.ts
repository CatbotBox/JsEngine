import {App, EntityQuery} from "../../src/engine/core";
import type {DebugWorld} from "../../src/engine/core";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import type {Modifiers} from "../../src/engine/input";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {
    activeRenderBackend,
    ASCII_PIXEL_FONT,
    Camera,
    GREEN_SHIFT,
    isGlyphColumnLit,
    RED_SHIFT,
    resolveTextColorRgb,
    ScreenSize,
    TextColor,
} from "../../src/engine/rendering";
import {MeshRenderStats} from "../../src/engine/rendering/3d";
import {isPixelFrame, MemoryPixelPresenter, RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import {nodePlatform} from "../../src/hosts/terminal";
import {DEMO_2D_PROJECT, DEMO_3D_PROJECT, startPixelsDemo} from "../support/demoProjects";
import {Demo2dCellsControlsSystem} from "../../demo/2d/backend/cells/demo2dCellsControlsSystem";
import {Demo2dHud} from "../../demo/2d/scripts/components";
import {UiText} from "../../src/engine/ui";
import {Demo3dCellsControlsSystem} from "../../demo/3d/backend/cells/demo3dCellsControlsSystem";
import {HALF} from "../../src/engine/math/units";

const FRAME_MS = 1000 / 60;
const START: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const RESIZED: PixelPresenterSize = {widthPx: 800, heightPx: 480};
const PIXELS_PER_SCREEN_UNIT_X = 8;
const PIXELS_PER_SCREEN_UNIT_Y = 16;
const BACKGROUND_RGB = 0x000000;
const HUD_CROSS_RGB = 0x00FFCC;
const HUD_GREEN_RGB = resolveTextColorRgb(TextColor.GREEN, BACKGROUND_RGB);
const HELP_CYAN_RGB = resolveTextColorRgb(TextColor.CYAN, BACKGROUND_RGB);
const PIXELS_PER_SPACE = 1000;
const SETTLE_FRAMES = 4;
const RESIZE_SETTLE_FRAMES = 2;
const CROSS_SIDE_SPRITE_PIXELS = 3;
const SPRITE_PIXEL_SIDE_PX = 8;
const CROSS_SIDE_PX = CROSS_SIDE_SPRITE_PIXELS * SPRITE_PIXEL_SIDE_PX;
const PLAYER_STEP_PX = 8;
const SPAWN_SETTLE_FRAMES = 3;
const MIN_SCENE_PIXEL_DIVISOR = 50;
const HUD_TOGGLE_FRAMES = 2;
const DEMO_3D_FPS_LINES = 2;
const DEMO_3D_HELP_TOP_PX = DEMO_3D_FPS_LINES * PIXELS_PER_SCREEN_UNIT_Y;
const SCENE_FPS_TEXT = "FPS: 0";

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(errorRecorder);

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function glyphMatches(frame: PixelFrame, character: string, left: number, top: number, litRgb: number, unlitRgb: number | undefined): boolean {
    const codePoint = character.codePointAt(0)!;
    for (let row = 0; row < PIXELS_PER_SCREEN_UNIT_Y; row++) {
        const bits = ASCII_PIXEL_FONT.glyphRowBits(codePoint, row);
        for (let column = 0; column < PIXELS_PER_SCREEN_UNIT_X; column++) {
            const rgb = rgbAt(frame, left + column, top + row);
            if (isGlyphColumnLit(bits, column) ? rgb !== litRgb : unlitRgb !== undefined && rgb !== unlitRgb) return false;
        }
    }
    return true;
}

function nonBackgroundPixels(frame: PixelFrame): number {
    let count = 0;
    for (let y = 0; y < frame.heightPx; y++) {
        for (let x = 0; x < frame.widthPx; x++) if (rgbAt(frame, x, y) !== BACKGROUND_RGB) count++;
    }
    return count;
}

function fpsCounterText(world: DebugWorld): string {
    const {hud} = new EntityQuery(world, [Demo2dHud]).getSingleton({hud: Demo2dHud});
    return world.entityManager.getComponent<UiText>(hud.fpsCounter, UiText)?.text ?? "";
}

function keyDown(input: Input, key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
    input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
}

function tapKey(input: Input, key: Key): void {
    keyDown(input, key);
    input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
}

function cameraScreenSize(world: DebugWorld): {x: number, y: number} {
    const {screenSize} = new EntityQuery(world, [Camera, ScreenSize]).getSingleton({screenSize: ScreenSize});
    return {x: screenSize.x, y: screenSize.y};
}

function expectFrameShape(presenter: MemoryPixelPresenter, world: DebugWorld, size: PixelPresenterSize, when: string): PixelFrame {
    const frame = presenter.lastFrame!;
    expect(frame !== undefined && isPixelFrame(frame), `a valid pixel frame was presented ${when}`);
    expect(frame.widthPx === size.widthPx && frame.heightPx === size.heightPx, `the frame is ${size.widthPx}x${size.heightPx} px ${when} (${frame.widthPx}x${frame.heightPx})`);
    expect(frame.pixelsPerScreenUnitX === PIXELS_PER_SCREEN_UNIT_X && frame.pixelsPerScreenUnitY === PIXELS_PER_SCREEN_UNIT_Y, `a screen unit is 8x16 px ${when}`);
    const screen = cameraScreenSize(world);
    const expectedX = size.widthPx / PIXELS_PER_SCREEN_UNIT_X, expectedY = size.heightPx / PIXELS_PER_SCREEN_UNIT_Y;
    expect(screen.x === expectedX && screen.y === expectedY, `the camera spans ${expectedX}x${expectedY} screen units ${when} (${screen.x}x${screen.y})`);
    return frame;
}

async function runDemo2d(): Promise<void> {
    log("--- 2D demo on pixels");
    const presenter = new MemoryPixelPresenter(START);
    const platform = new MemoryPlatform({fileSource: nodePlatform().files});
    const world = new App({platform}).createDebugWorld();
    const input = world.resources.getOrCreate(Input);
    await startPixelsDemo(world, presenter, DEMO_2D_PROJECT);
    expect(activeRenderBackend(world) === "pixels", "the pixel installer marked the world as rendering through pixels");
    expect(world.tryGetSystem(Demo2dCellsControlsSystem) === undefined, "the pixel world has no cells half-block control");

    const tick = () => {
        world.step(FRAME_MS);
    };
    for (let frame = 0; frame < SETTLE_FRAMES; frame++) tick();

    const started = expectFrameShape(presenter, world, START, "on start");
    const centerX = START.widthPx * HALF, centerY = START.heightPx * HALF;
    const crossLeft = centerX - CROSS_SIDE_PX * HALF, crossTop = centerY - CROSS_SIDE_PX * HALF;
    const playerRgb = rgbAt(started, centerX, centerY);
    expect(playerRgb !== BACKGROUND_RGB, `the player cross's centre is painted at the screen centre (#${playerRgb.toString(16)})`);
    expect(rgbAt(started, crossLeft, crossTop) === BACKGROUND_RGB, "the player cross's transparent corner shows the background");
    const counterTop = START.heightPx - PIXELS_PER_SCREEN_UNIT_Y;
    const hudCrossX = START.widthPx - CROSS_SIDE_PX * HALF, hudCrossY = START.heightPx - CROSS_SIDE_PX * HALF;
    expect(glyphMatches(started, "F", 0, counterTop, HUD_GREEN_RGB, BACKGROUND_RGB), "the fading-pixel counter's F is drawn in the 8x16 font, bottom-left, in green");
    const hudCrossCenter = rgbAt(started, hudCrossX, hudCrossY);
    expect(hudCrossCenter === HUD_CROSS_RGB, `the HUD cross is anchored bottom-right (#${hudCrossCenter.toString(16)})`);
    const fpsText = fpsCounterText(world);
    expect(fpsText !== SCENE_FPS_TEXT, `the FPS counter's UiText shows a measured rate (${fpsText})`);
    const fpsLeft = START.widthPx - fpsText.length * PIXELS_PER_SCREEN_UNIT_X;
    expect(glyphMatches(started, fpsText[0], fpsLeft, 0, HUD_GREEN_RGB, BACKGROUND_RGB), "the FPS counter is drawn right-aligned at the top-right, in green");

    tapKey(input, Key.Tab);
    for (let frame = 0; frame < HUD_TOGGLE_FRAMES; frame++) tick();
    const hidden = presenter.lastFrame!;
    expect(!glyphMatches(hidden, "F", 0, counterTop, HUD_GREEN_RGB, BACKGROUND_RGB) && rgbAt(hidden, hudCrossX, hudCrossY) === BACKGROUND_RGB,
        "Tab disables the hud entity and its UI labels and cross disappear");
    tapKey(input, Key.Tab);
    for (let frame = 0; frame < HUD_TOGGLE_FRAMES; frame++) tick();
    const shown = presenter.lastFrame!;
    expect(glyphMatches(shown, "F", 0, counterTop, HUD_GREEN_RGB, BACKGROUND_RGB) && rgbAt(shown, hudCrossX, hudCrossY) === HUD_CROSS_RGB,
        "Tab again enables the hud entity and the HUD is drawn again");

    keyDown(input, Key.Up);
    tick();
    const moved = presenter.lastFrame!;
    expect(rgbAt(moved, centerX, centerY - PLAYER_STEP_PX) === playerRgb && rgbAt(moved, centerX, centerY + PLAYER_STEP_PX - 1) !== playerRgb,
        "half a screen unit up moves the player cross 8 px");

    const entitiesBeforeSpace = world.enabledEntityCount;
    keyDown(input, Key.Space);
    for (let frame = 0; frame < SPAWN_SETTLE_FRAMES; frame++) tick();
    expect(world.enabledEntityCount === entitiesBeforeSpace + PIXELS_PER_SPACE, `Space spawned ${PIXELS_PER_SPACE} pixels (${entitiesBeforeSpace} -> ${world.enabledEntityCount})`);

    keyDown(input, Key.H);
    tick();
    expect(errors.length === 0, "the half-block key does nothing on pixels");

    presenter.resize(RESIZED.widthPx, RESIZED.heightPx);
    for (let frame = 0; frame < RESIZE_SETTLE_FRAMES; frame++) tick();
    const resized = expectFrameShape(presenter, world, RESIZED, "after a resize");
    const resizedHudCross = rgbAt(resized, RESIZED.widthPx - CROSS_SIDE_PX * HALF, RESIZED.heightPx - CROSS_SIDE_PX * HALF);
    expect(resizedHudCross === HUD_CROSS_RGB, "the HUD cross follows the resize to the new bottom-right");
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);

    keyDown(input, Key.C, {...NO_MODIFIERS, ctrl: true});
    tick();
    expect(platform.quitCount === 1, "Ctrl+C stopped the world and quit the platform");
}

async function runDemo3d(): Promise<void> {
    log("--- 3D demo on pixels");
    const host = nodePlatform();
    const platform = new MemoryPlatform({fileSource: host.files, inflate: host.inflate});
    const presenter = new MemoryPixelPresenter(START);
    const world = new App({platform}).createDebugWorld();
    const input = world.resources.getOrCreate(Input);
    await startPixelsDemo(world, presenter, DEMO_3D_PROJECT);
    expect(activeRenderBackend(world) === "pixels", "the pixel installer marked the world as rendering through pixels");
    expect(world.tryGetSystem(Demo3dCellsControlsSystem) === undefined, "the pixel world has no cells half-block control");

    const stats = world.resources.tryGet(MeshRenderStats);
    let maxTriangles = 0;
    const tick = () => {
        world.step(FRAME_MS);
        platform.advance(FRAME_MS);
        maxTriangles = Math.max(maxTriangles, stats?.trianglesDrawn ?? 0);
    };
    for (let frame = 0; frame < SETTLE_FRAMES; frame++) tick();
    keyDown(input, Key.N);
    keyDown(input, Key.Space);
    for (let frame = 0; frame < SPAWN_SETTLE_FRAMES; frame++) tick();

    const frame = expectFrameShape(presenter, world, START, "in 3D");
    const scenePixels = nonBackgroundPixels(frame);
    const framePixels = START.widthPx * START.heightPx;
    expect(maxTriangles > 0, `the mesh pass drew triangles (up to ${maxTriangles} in one frame)`);
    expect(scenePixels > framePixels / MIN_SCENE_PIXEL_DIVISOR, `the scene painted pixels (${scenePixels}/${framePixels})`);
    expect(glyphMatches(frame, "c", 0, DEMO_3D_HELP_TOP_PX, HELP_CYAN_RGB, undefined), "the controls help starts with a cyan 8x16 c at the left, below the FPS lines");

    tapKey(input, Key.Tab);
    for (let step = 0; step < HUD_TOGGLE_FRAMES; step++) tick();
    expect(!glyphMatches(presenter.lastFrame!, "c", 0, DEMO_3D_HELP_TOP_PX, HELP_CYAN_RGB, undefined), "Tab disables the hud entity and the controls help disappears");
    tapKey(input, Key.Tab);
    for (let step = 0; step < HUD_TOGGLE_FRAMES; step++) tick();
    expect(glyphMatches(presenter.lastFrame!, "c", 0, DEMO_3D_HELP_TOP_PX, HELP_CYAN_RGB, undefined), "Tab again enables the hud entity and the controls help is drawn again");
    expect(stats?.rasterWorkers === 0, "the raster stayed single-threaded without platform workers");
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);

    keyDown(input, Key.C, {...NO_MODIFIERS, ctrl: true});
    tick();
    expect(platform.quitCount === 1, "Ctrl+C stopped the world and quit the platform");
}

async function main(): Promise<void> {
    await runDemo2d();
    await runDemo3d();
    consoleOverride.removeConsoleEventListener(errorRecorder);

    if (failures > 0) {
        console.error(`${failures} pixel demo smoke-test failures`);
        process.exit(1);
    }
    log("pixel demo smoke test OK");
}

void main();

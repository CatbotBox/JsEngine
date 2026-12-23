import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {ENGINE_MARK_COLORS} from "../../engine/project/engineMark";
import {DEFAULT_SPLASH_DURATION_MS} from "../../engine/project/projectSplash";
import {showProjectSplash} from "../../engine/project/splashScreen";
import {startGame} from "../../engine/project/startGame";
import {GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {installPixelsBackend} from "./pixelsBackend";
import {boundsOf, rgbAt} from "./testing/pixelFrames";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const WIDTH_PX = 640;
const HEIGHT_PX = 384;
const SETTLE_STEPS = 3;
const MARK_CYAN = "c";
const CYAN_SPAN_MARK_PIXELS = 8;
const BACKGROUND_RGB = 0x0B0F1C;

describe("the splash screen on the pixels backend", () => {
    test("fills the screen with its dark background and draws each engine mark pixel a screen unit wide", async () => {
        const presenter = new MemoryPixelPresenter({widthPx: WIDTH_PX, heightPx: HEIGHT_PX});
        const world = new World({platform: new MemoryPlatform()});
        installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
        await startGame(world, {splash: {settings: {durationMs: DEFAULT_SPLASH_DURATION_MS, skippable: true}, show: showProjectSplash}});
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const frame = presenter.lastFrame!, [red, green, blue] = ENGINE_MARK_COLORS[MARK_CYAN];
        expect([rgbAt(frame, 0, 0), rgbAt(frame, WIDTH_PX - 1, HEIGHT_PX - 1)]).toEqual([BACKGROUND_RGB, BACKGROUND_RGB]);
        const {left, right} = boundsOf(frame, red << RED_SHIFT | green << GREEN_SHIFT | blue);
        expect(right - left).toBe(CYAN_SPAN_MARK_PIXELS * frame.pixelsPerScreenUnitX);
        expect(Math.abs(left + right - WIDTH_PX) <= frame.pixelsPerScreenUnitX).toBe(true);
    });
});

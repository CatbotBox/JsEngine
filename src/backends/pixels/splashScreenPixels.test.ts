import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {ENGINE_MARK_COLORS} from "../../engine/project/engineMark";
import type {EngineMarkRgb} from "../../engine/project/engineMark";
import {DEFAULT_SPLASH_DURATION_MS} from "../../engine/project/projectSplash";
import {showProjectSplash} from "../../engine/project/splashScreen";
import {startGame} from "../../engine/project/startGame";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const WIDTH_PX = 640;
const HEIGHT_PX = 384;
const SETTLE_STEPS = 3;
const MARK_CYAN = "c";
const CYAN_SPAN_MARK_PIXELS = 8;
const BACKGROUND: EngineMarkRgb = [11, 15, 28];
const RED = 0, GREEN = 1, BLUE = 2;

function rgbAt(frame: PixelFrame, xPx: number, yPx: number): EngineMarkRgb {
    const i = (yPx * frame.widthPx + xPx) * RGBA_BYTES_PER_PIXEL;
    return [frame.rgba[i + RED], frame.rgba[i + GREEN], frame.rgba[i + BLUE]];
}

function columnsShowing(frame: PixelFrame, rgb: EngineMarkRgb): number[] {
    const columns: number[] = [];
    for (let yPx = 0; yPx < frame.heightPx; yPx++) {
        for (let xPx = 0; xPx < frame.widthPx; xPx++) {
            if (rgbAt(frame, xPx, yPx).every((channel, index) => channel === rgb[index])) columns.push(xPx);
        }
    }
    return columns;
}

describe("the splash screen on the pixels backend", () => {
    test("fills the screen with its dark background and draws each engine mark pixel a screen unit wide", async () => {
        const presenter = new MemoryPixelPresenter({widthPx: WIDTH_PX, heightPx: HEIGHT_PX});
        const world = new World({platform: new MemoryPlatform()});
        installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
        await startGame(world, {splash: {settings: {durationMs: DEFAULT_SPLASH_DURATION_MS, skippable: true}, show: showProjectSplash}});
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const frame = presenter.lastFrame!;
        expect([rgbAt(frame, 0, 0), rgbAt(frame, WIDTH_PX - 1, HEIGHT_PX - 1)]).toEqual([BACKGROUND, BACKGROUND]);
        const cyan = columnsShowing(frame, ENGINE_MARK_COLORS[MARK_CYAN]);
        const spanPx = Math.max(...cyan) - Math.min(...cyan) + 1;
        expect(spanPx).toBe(CYAN_SPAN_MARK_PIXELS * frame.pixelsPerScreenUnitX);
        expect(Math.abs(Math.min(...cyan) + Math.max(...cyan) + 1 - WIDTH_PX) <= frame.pixelsPerScreenUnitX).toBe(true);
    });
});

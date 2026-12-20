import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createLinesScene} from "../../engine/testing/uiLinesScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {boxPaintOf, installUiBoxPaint} from "../../engine/ui/boxPaint";
import {UiBoxPaintPainter} from "../../engine/ui/boxPaint/uiBoxPaintPainter";
import {UI_DRAW_FILL, UI_DRAW_IMAGE, UI_DRAW_PAINTER} from "../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiSize} from "../../engine/ui/node/uiSize";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {PIXELS_UI_LINES_PASSES} from "./pixelsUiLinesPasses";
import {PIXELS_UI_PASSES} from "./pixelsUiPasses";
import {installPixelsBackend} from "./pixelsBackend";
import {commandKindsOf, NO_COMMAND_KINDS, UiCommandKindsDrawnElsewhere} from "./uiCommandKindsDrawnElsewhere";
import type {UiCommandKindClaim} from "./uiCommandKindsDrawnElsewhere";

const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const LINES_UNITS = {width: 20, height: 4};
const LINE_ROW = 2, LINE_FROM = 1, LINE_TO = 10, LINE_PROBE_COLUMN = 5;
const BOX = {x: 2, y: 5, width: 6, height: 2};
const FILL_RGB = 0x203040, BACKGROUND_RGB = 0x000000;
const LINE_RGB = 0xff0000;
const PAINTERS = commandKindsOf([UI_DRAW_PAINTER]);
const FILLS_AND_IMAGES = commandKindsOf([UI_DRAW_FILL, UI_DRAW_IMAGE]);
const CLAIMS_NONE = false;
const PAINTER: UiDrawPainter = {paint: () => undefined};

function claimOf(kinds: number, claimsPainter?: (painterOrNone: UiDrawPainter | undefined) => boolean): UiCommandKindClaim {
    return {claimedCommandKinds: () => kinds, ...(claimsPainter === undefined ? {} : {claimsPainter})};
}

function render(): World {
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, new MemoryPixelPresenter(SIZE), [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES]);
    installUiBoxPaint(world, []);
    const em = world.entityManager;
    em.createEntity("camera", [new Camera()]);
    createLinesScene(em, LINES_UNITS, LINES_UNITS).line(LINE_FROM, LINE_ROW, LINE_TO, LINE_ROW, TextColor.packedRgb(LINE_RGB));
    em.createEntity("box", [
        Object.assign(new UiSize(), {widthMode: "fixed", width: BOX.width, heightMode: "fixed", height: BOX.height}),
        Object.assign(new UiOffset(), {x: BOX.x, y: BOX.y}),
        boxPaintOf({fillColor: TextColor.packedRgb(FILL_RGB)}),
    ]);
    settle(world);
    return world;
}

function settle(world: World): void {
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
}

function boxRgb(world: World): number {
    return world.resources.get(PixelFramebuffer).rgbAt((BOX.x + 1) * UNIT_WIDTH_PX, (BOX.y + 1) * UNIT_HEIGHT_PX);
}

function lineRgb(world: World): number {
    return world.resources.get(PixelFramebuffer).rgbAt(LINE_PROBE_COLUMN * UNIT_WIDTH_PX, LINE_ROW * UNIT_HEIGHT_PX);
}

describe("UiCommandKindsDrawnElsewhere", () => {
    test("combines every claim's kinds, and moves its version on each claim added and each held claim removed", () => {
        const claims = new UiCommandKindsDrawnElsewhere(), painters = claimOf(PAINTERS), others = claimOf(FILLS_AND_IMAGES);
        expect([claims.kinds(), claims.version]).toEqual([NO_COMMAND_KINDS, 0]);
        claims.add(painters);
        claims.add(others);
        expect([claims.kinds(), claims.version]).toEqual([PAINTERS | FILLS_AND_IMAGES, 2]);
        claims.remove(others);
        claims.remove(others);
        expect([claims.kinds(), claims.version]).toEqual([PAINTERS, 3]);
    });

    test("a painter counts as claimed when a claim on painters takes it, every painter when the claim does not choose", () => {
        const claims = new UiCommandKindsDrawnElsewhere();
        claims.add(claimOf(FILLS_AND_IMAGES, () => true));
        expect(claims.claimsPainter(PAINTER)).toBe(false);
        const choosy = claimOf(PAINTERS, painterOrNone => painterOrNone instanceof UiBoxPaintPainter);
        claims.add(choosy);
        expect([claims.claimsPainter(PAINTER), claims.claimsPainter(new UiBoxPaintPainter())]).toEqual([false, true]);
        claims.remove(choosy);
        claims.add(claimOf(PAINTERS));
        expect(claims.claimsPainter(PAINTER)).toBe(true);
    });
});

describe("the CPU UI pass under painter claims", () => {
    test("skips only the painters a claim takes, and a new claim redraws the frame in full even when the claimed kinds stay the same", () => {
        const world = render(), claims = world.resources.getOrCreate(UiCommandKindsDrawnElsewhere);
        expect([boxRgb(world), lineRgb(world)]).toEqual([FILL_RGB, LINE_RGB]);
        claims.add(claimOf(PAINTERS, () => CLAIMS_NONE));
        settle(world);
        expect([boxRgb(world), lineRgb(world)]).toEqual([FILL_RGB, LINE_RGB]);
        const boxPaintClaim = claimOf(PAINTERS, painterOrNone => painterOrNone instanceof UiBoxPaintPainter);
        claims.add(boxPaintClaim);
        settle(world);
        expect([boxRgb(world), lineRgb(world)]).toEqual([BACKGROUND_RGB, LINE_RGB]);
        claims.remove(boxPaintClaim);
        settle(world);
        expect(boxRgb(world)).toBe(FILL_RGB);
    });
});

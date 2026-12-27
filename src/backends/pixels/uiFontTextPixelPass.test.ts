import {describe, expect, test} from "../../engine/testing/harness";
import type {EntityManager} from "../../engine/core";
import {HALF} from "../../engine/math/units";
import {Color} from "../../engine/rendering/color";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {quantisedAdvanceUnits} from "../../engine/rendering/text/canvasFontFace";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {installUiFontText} from "../../engine/ui/font/uiFontTextSystem";
import {BAR_ASCENT_PER_EM, BAR_DESCENT_PER_EM, BAR_INK_WIDTH_PX, BarGlyphCanvas} from "../../engine/testing/barGlyphCanvas";
import {attachChildren, fixedWidth} from "../../engine/testing/uiTestRig";
import {colouredText, startLayout} from "../../engine/testing/uiWidgetScenes";
import type {PixelFrame} from "./pixelFrame";
import {boundsOf, rgbAt, tileMarksOf} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const YELLOW = resolveTextColorRgb(TextColor.YELLOW, Color.BLACK);
const LOOK_DEFAULT = Color.hex("#d8dee9");
const TEXT = "aaaaaa";
const CLIPPED = true;
const SIZE_ROWS = 0.75;
const A_ADVANCE_PER_EM = 0.3;
const FONT_PX = SIZE_ROWS * UNIT_HEIGHT_PX;
const ASCENT_PX = BAR_ASCENT_PER_EM * FONT_PX;
const BASELINE_PX = Math.round((UNIT_HEIGHT_PX - ASCENT_PX - BAR_DESCENT_PER_EM * FONT_PX) * HALF + ASCENT_PX);
const ADVANCE_PX = quantisedAdvanceUnits(A_ADVANCE_PER_EM * SIZE_ROWS * SCREEN_UNIT_HEIGHT_PER_WIDTH) * UNIT_WIDTH_PX;
const PENS_PX = Array.from(TEXT, (_, glyph) => Math.round(glyph * ADVANCE_PX));
const INK_COLUMNS = PENS_PX.flatMap(pen => Array.from({length: BAR_INK_WIDTH_PX}, (_, column) => pen + column));

function inkColumns(frame: PixelFrame): number[] {
    return Array.from({length: frame.widthPx}, (_, x) => x).filter(x => rgbAt(frame, x, BASELINE_PX - 1) === YELLOW);
}

function render(build: (entityManager: EntityManager) => void): PixelScene {
    const scene = new PixelScene();
    scene.world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas(new Map([["a", A_ADVANCE_PER_EM]])).create));
    installUiFontText(scene.world, {family: "Fake Sans", sizeRows: SIZE_ROWS, defaultForeground: TextColor.packedRgb(LOOK_DEFAULT)});
    build(scene.entityManager);
    scene.settle();
    return scene;
}

describe("font text on the pixels backend", () => {
    test("each glyph sits at its accumulated pen rounded to a device pixel, its ink ending on the baseline centred in the row, in tiles marked for the gpu overlay", () => {
        const scene = render(em => em.createEntity("label", [colouredText(TEXT, TextColor.YELLOW)]));
        expect(PENS_PX).not.toEqual(Array.from(TEXT, (_, glyph) => glyph * Math.round(ADVANCE_PX)));
        expect(inkColumns(scene.frame())).toEqual(INK_COLUMNS);
        const {top, bottom} = boundsOf(scene.frame(), YELLOW), {drawnTiles, unmarkedDrawnPixels} = tileMarksOf(scene.framebuffer, Color.BLACK);
        expect([top, bottom, drawnTiles > 1, unmarkedDrawnPixels]).toEqual([BASELINE_PX - Math.round(ASCENT_PX), BASELINE_PX, true, 0]);
    });

    test("glyphs are cut by the command's clip", () => {
        const scene = render(em => {
            const panel = em.createEntity("panel", [startLayout(CLIPPED), fixedWidth(1)]);
            attachChildren(em, panel, [em.createEntity("label", [colouredText(TEXT, TextColor.YELLOW), fixedWidth(4)])]);
        });
        expect(inkColumns(scene.frame())).toEqual(INK_COLUMNS.filter(column => column < UNIT_WIDTH_PX));
        expect(rgbAt(scene.frame(), UNIT_WIDTH_PX - 1, BASELINE_PX - 1)).toBe(YELLOW);
    });

    test("text in the default colour takes the default foreground set with the font", () => {
        const scene = render(em => em.createEntity("label", [colouredText(TEXT, TextColor.DEFAULT)]));
        expect(rgbAt(scene.frame(), 0, BASELINE_PX - 1)).toBe(LOOK_DEFAULT);
    });
});

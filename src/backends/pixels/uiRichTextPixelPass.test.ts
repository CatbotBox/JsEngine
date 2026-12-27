import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {PixelFontGlyphSource} from "../../engine/rendering/text/pixelFontGlyphSource";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {BarGlyphCanvas} from "../../engine/testing/barGlyphCanvas";
import {fixedWidth, pointerAt, rectOf, scaled, stepWith} from "../../engine/testing/uiTestRig";
import {UI_INPUT_SYSTEMS} from "../../engine/ui";
import {installUiFontText} from "../../engine/ui/font/uiFontTextSystem";
import {builtInUiRichTextTheme, UI_RICH_TEXT_SYSTEMS, UiRichText} from "../../engine/ui/richText";
import {boundsOf} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const TEXT_COLUMNS = 8;
const TWICE = 2;
const NARROW_ADVANCE_PER_EM = 0.3;
const FONT_SIZE_ROWS = 0.75;
const HEADING_FAMILY = "Fake Title";
const WIDE_ADVANCE_PER_EM = 0.9;
const YELLOW = resolveTextColorRgb(TextColor.YELLOW, Color.BLACK);
const RED = resolveTextColorRgb(TextColor.RED, Color.BLACK);
const BLUE = resolveTextColorRgb(TextColor.BLUE, Color.BLACK);

function richTextScene(): PixelScene {
    return new PixelScene({systems: [...UI_INPUT_SYSTEMS, ...UI_RICH_TEXT_SYSTEMS]});
}

describe("rich text on the pixels backend", () => {
    test("code glyphs stand in whole columns after the font's prose, on their background", () => {
        const scene = richTextScene();
        scene.world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas(new Map([["a", NARROW_ADVANCE_PER_EM]])).create));
        installUiFontText(scene.world, {family: "Fake Sans", sizeRows: FONT_SIZE_ROWS, defaultForeground: TextColor.WHITE});
        const spans = [{text: "aaaa", foreground: TextColor.RED}, {text: "bb", font: "code", foreground: TextColor.YELLOW, background: TextColor.BLUE}];
        scene.entityManager.createEntity("text", [Object.assign(new UiRichText(), {spans})]);
        const frame = scene.settle(), prose = boundsOf(frame, RED), code = boundsOf(frame, BLUE), codeInk = boundsOf(frame, YELLOW);
        expect([code.right - code.left, code.bottom - code.top]).toEqual([2 * UNIT_WIDTH_PX, UNIT_HEIGHT_PX]);
        expect([prose.right <= code.left, code.left < 4 * UNIT_WIDTH_PX, codeInk.left >= code.left, codeInk.right <= code.right]).toEqual([true, true, true, true]);
    });

    test("a heading span takes the heading family's width on one row, the prose after it follows, and without a heading family the frame is the prose one", () => {
        const frameOf = (font: "heading" | "prose", headingFamily?: string) => {
            const scene = richTextScene(), canvas = new BarGlyphCanvas(new Map([["a", NARROW_ADVANCE_PER_EM]]), new Map([[HEADING_FAMILY, WIDE_ADVANCE_PER_EM]]));
            scene.world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), canvas.create));
            installUiFontText(scene.world, {family: "Fake Sans", sizeRows: FONT_SIZE_ROWS, headingFamily});
            const spans = [{text: "aaaa", font, foreground: TextColor.RED}, {text: "a", foreground: TextColor.YELLOW}];
            scene.entityManager.createEntity("text", [Object.assign(new UiRichText(), {spans})]);
            return scene.settle();
        };
        const plain = frameOf("prose"), unset = frameOf("heading"), titled = frameOf("heading", HEADING_FAMILY);
        expect(unset.rgba).toEqual(plain.rgba);
        expect(boundsOf(titled, RED).right).toBeGreaterThan(boundsOf(plain, RED).right);
        expect(boundsOf(titled, YELLOW).left).toBeGreaterThan(boundsOf(titled, RED).right - 1);
        expect(boundsOf(titled, RED).bottom).toBeLessThan(UNIT_HEIGHT_PX + 1);
    });

    test("a scaled heading draws larger glyphs, and hovering a wrapped link fills both of its lines", () => {
        const scene = richTextScene(), theme = builtInUiRichTextTheme("window");
        const spans = [{text: "A "}, {text: "to there", link: "x"}];
        const text = scene.entityManager.createEntity("text", [Object.assign(new UiRichText(), {spans}), fixedWidth(TEXT_COLUMNS), scaled(TWICE)]);
        scene.settle();
        expect(rectOf(scene.entityManager, text)).toEqual([0, 0, TEXT_COLUMNS, 2]);
        const x = 3 * TWICE, hoverRgb = resolveTextColorRgb(theme.hoveredLinkBackground, Color.BLACK);
        expect(boundsOf(scene.frame(), hoverRgb).pixels).toBe(0);
        stepWith(scene.world, [pointerAt("pointerMove", x, 1)]);
        const hovered = boundsOf(scene.frame(), hoverRgb);
        expect([hovered.left, hovered.top, hovered.right, hovered.bottom]).toEqual([0, 0, 5 * UNIT_WIDTH_PX * TWICE, 2 * UNIT_HEIGHT_PX * TWICE]);
    });
});

import {describe, expect, test} from "../../../engine/testing/harness";
import type {Component, Entity, EntityManager} from "../../../engine/core";
import {Color} from "../../../engine/rendering/color";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {HostGlyphSource} from "../../../engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../../engine/rendering/textColor";
import {UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UI_TOGGLE_SYSTEMS, UiBox, UiButton, UiButtonTheme, UiFocus, UiTextField, UiToggle, UiWorldView} from "../../../engine/ui";
import {boxPaintOf, installUiBoxPaint} from "../../../engine/ui/boxPaint";
import {installUiFontText} from "../../../engine/ui/font/uiFontTextSystem";
import type {UiBorderStyle} from "../../../engine/ui/layout/flexStyle";
import {UiLines} from "../../../engine/ui/lines/uiLines";
import type {UiLayout} from "../../../engine/ui";
import {BarGlyphCanvas} from "../../../engine/testing/barGlyphCanvas";
import {attachChildren, fixedSize, scaled, sortedAt} from "../../../engine/testing/uiTestRig";
import {colouredText, filled, offsetBy, pictureOf, startLayout} from "../../../engine/testing/uiWidgetScenes";
import {RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import type {PixelFrame} from "../../pixels/pixelFrame";
import {PIXELS_UI_TOGGLE_PASSES} from "../../pixels/pixelsUiTogglePasses";
import {PixelScene} from "../../pixels/testing/pixelScene";
import {PIXELS_UI_LINES_PASSES} from "../../pixels/uiLinesPixelPassSystem";
import {PIXELS_UI_PASSES} from "../../pixels/uiPixelPassSystem";
import {PIXELS_UI_WORLD_VIEW_PASSES} from "../../pixels/uiWorldViewPixelPassSystem";
import {decodedInstances, edges} from "../testing/uiGpuBuilding";
import {captureUiGpuFrame, lookAlikeReportOf} from "../testing/uiGpuFrameCapture";
import type {UiGpuFrameCapture} from "../testing/uiGpuFrameCapture";
import {withClip, withColor, withInstancesMovedToEnd, withLinesShifted, withoutInstance, withRect, withSwappedInstances} from "../testing/uiGpuInstanceMutations";
import {slantedWireRunsOf, wireRunsOf} from "../testing/uiGpuLineLookAlike";
import type {DecodedUiGpuInstance, UiGpuInstanceWords} from "../testing/uiGpuReferenceRaster";
import {UI_GPU_FILL, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_LINE, UI_GPU_OUTLINE, UI_GPU_ROUNDED_FILL, UI_GPU_WORLD_VIEW, uiGpuColorOf} from "./uiGpuInstances";

const SIZE = {widthPx: 480, heightPx: 240};
const WHOLE_FRAME = edges(0, 0, SIZE.widthPx, SIZE.heightPx);
const CLIPPED = true;
const WRONG_COLOR = uiGpuColorOf(Color.hex("#123456"), CHANNEL_MAX);
const WITH_CANVAS_FONT = true;
const ICON = SpriteImage.fromPixels(3, 2, Uint8Array.from([
    CHANNEL_MAX, 0, 0, CHANNEL_MAX, 0, CHANNEL_MAX, 0, 128, 0, 0, CHANNEL_MAX, CHANNEL_MAX,
    200, 200, 200, 0, 40, 80, 120, CHANNEL_MAX, CHANNEL_MAX, CHANNEL_MAX, CHANNEL_MAX, 64,
]));

function spaced(direction: "row" | "column", clip?: boolean): UiLayout {
    return Object.assign(startLayout(clip), {direction, gap: 1, paddingLeft: 1, paddingTop: 1});
}

function bordered(background: TextColor, border: UiBorderStyle, borderColor: TextColor, cornerRadius: number): UiBox {
    return Object.assign(new UiBox(), {background, border, borderColor, cornerRadius});
}

function toggle(on: boolean): Component[] {
    return [Object.assign(new UiToggle(), {on, look: "checkbox"}), Object.assign(new UiButton(), {border: "none", paddingX: 0}), colouredText("Log", TextColor.BRIGHT_WHITE)];
}

function group(em: EntityManager, components: readonly Component[], children: readonly (Entity | readonly Component[])[]): Entity {
    const parent = em.createEntity("group", [...components]);
    attachChildren(em, parent, children.map(child => typeof child === "number" ? child : em.createEntity("child", [...child as readonly Component[]])));
    return parent;
}

function buildShapes({world, entityManager: em}: PixelScene): void {
    installUiBoxPaint(world, []);
    world.resources.insert(new UiButtonTheme());
    const field = em.createEntity("field", [Object.assign(new UiTextField(), {text: "ab", caretColor: TextColor.BRIGHT_YELLOW, selectOnFocus: false}), fixedSize(6, 3)]);
    const lines = new UiLines();
    lines.line(0.5, 0.25, 9.5, 0.25, TextColor.BRIGHT_WHITE, 1);
    lines.line(1, 0.75, 1, 3.5, TextColor.YELLOW, 3);
    lines.polyline([2, 4, 6, 9, 14], [1, 3.4, 1.3, 3.8, 2.1], TextColor.BRIGHT_CYAN, 2);
    lines.line(3, 3.8, 8, 0.2, TextColor.BRIGHT_MAGENTA, 3);
    const paintFill = TextColor.hex("#2a6f97"), hairlineColor = TextColor.hex("#f0c808");
    group(em, [spaced("row")], [
        group(em, [spaced("column")], [
            [fixedSize(8, 3), bordered(TextColor.BLUE, "single", TextColor.BRIGHT_WHITE, 0)],
            [fixedSize(8, 3), bordered(TextColor.GREEN, "double", TextColor.BRIGHT_WHITE, 1)],
            [fixedSize(8, 3), bordered(TextColor.RED, "thick", TextColor.YELLOW, 2)],
        ]),
        group(em, [spaced("column")], [
            group(em, [spaced("column", CLIPPED), fixedSize(5, 2)], [[fixedSize(12, 4), bordered(TextColor.CYAN, "single", TextColor.BRIGHT_WHITE, 1)]]),
            group(em, [scaled(1.5), spaced("column")], [[fixedSize(6, 2), bordered(TextColor.MAGENTA, "single", TextColor.BRIGHT_WHITE, 1)], [colouredText("zoom", TextColor.BRIGHT_GREEN)]]),
            field,
        ]),
        group(em, [spaced("column")], [
            [colouredText("Hello, 42", TextColor.BRIGHT_WHITE)],
            group(em, [spaced("column", CLIPPED), fixedSize(5, 2)], [group(em, [scaled(1.5), startLayout()], [[colouredText("clipped text", TextColor.BRIGHT_YELLOW)]])]),
            group(em, [startLayout(CLIPPED), fixedSize(12, 4), filled(TextColor.BLUE)], [[lines, fixedSize(16, 4)]]),
        ]),
        group(em, [spaced("column")], [
            [fixedSize(7, 2), bordered(TextColor.DEFAULT, "none", TextColor.DEFAULT, 1), boxPaintOf({fillColor: paintFill, fillOpacity: 0.5, hairlineEdges: "all", hairlineColor})],
            [fixedSize(7, 2), boxPaintOf({fillColor: paintFill, hairlineEdges: "bottom", hairlinePx: 2, hairlineColor})],
            group(em, [Object.assign(startLayout(), {direction: "row", gap: 1})], [[pictureOf(ICON, {tint: Color.hex("#e0a84a"), fit: "stretch"}), fixedSize(5, 2)], [pictureOf(ICON, {opacity: 0.6})]]),
            group(em, [Object.assign(startLayout(), {direction: "row", gap: 1})], [toggle(true), toggle(false)]),
        ]),
    ]);
    world.resources.getOrCreate(UiFocus).focus(field);
}

function capturedShapes(withCanvasFont: boolean = false): UiGpuFrameCapture {
    const scene = new PixelScene({size: SIZE, systems: [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS], passes: [...PIXELS_UI_PASSES, ...PIXELS_UI_TOGGLE_PASSES, ...PIXELS_UI_LINES_PASSES]});
    if (withCanvasFont) {
        scene.world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
        installUiFontText(scene.world, {family: "Fake Sans", sizeRows: 0.75});
    }
    buildShapes(scene);
    scene.settle();
    return captureUiGpuFrame(scene.world);
}

function capturedWorldViewUnderPopup(): UiGpuFrameCapture {
    const scene = new PixelScene({size: SIZE, passes: [...PIXELS_UI_PASSES, ...PIXELS_UI_WORLD_VIEW_PASSES]}), em = scene.entityManager, source = new RecordingWorldViewSource();
    const texels = Array.from({length: 80 * 40}, (_, pixel) => [pixel % 80 * 3, Math.floor(pixel / 80) * 5, 0x80, CHANNEL_MAX]);
    const frame: PixelFrame = {widthPx: 80, heightPx: 40, rgba: Uint8ClampedArray.from(texels.flat()), pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16};
    source.present(frame);
    group(em, [startLayout()], [group(em, [startLayout(CLIPPED), fixedSize(16, 10), filled(TextColor.BLUE)], [
        [Object.assign(new UiWorldView(), {source, pixelScale: 2}), fixedSize(20, 5)],
        [colouredText("under the popup", TextColor.BRIGHT_WHITE)],
        [pictureOf(ICON, {fit: "stretch"}), fixedSize(5, 2)],
    ])]);
    group(em, [sortedAt(1), offsetBy(4, 3), startLayout(), fixedSize(10, 6), bordered(TextColor.RED, "single", TextColor.BRIGHT_WHITE, 0)], [[colouredText("menu item", TextColor.BRIGHT_YELLOW)], [pictureOf(ICON)]]);
    scene.settle();
    return captureUiGpuFrame(scene.world);
}

function isLine({kind}: DecodedUiGpuInstance): boolean {
    return kind === UI_GPU_LINE;
}

function cutByClip({rect, clip}: DecodedUiGpuInstance): boolean {
    return rect.left < clip.left || rect.top < clip.top || rect.right > clip.right || rect.bottom > clip.bottom;
}

function shifted({instances}: UiGpuFrameCapture, index: number): UiGpuInstanceWords {
    const {left, top, right, bottom} = decodedInstances(instances.words, instances.count)[index].rect;
    return withRect(instances, index, edges(left + 1, top, right + 1, bottom));
}

type Mistake = readonly [name: string, instances: UiGpuInstanceWords];

function unnoticed(capture: UiGpuFrameCapture, mistakes: readonly Mistake[]): string[] {
    return mistakes.filter(([, instances]) => lookAlikeReportOf(capture, instances).alike).map(([name]) => name);
}

describe("the gpu UI look-alike comparison", () => {
    const capture = capturedShapes(), drawn = capture.instances, instances = decodedInstances(drawn.words, drawn.count);

    function indexOf(matches: (instance: DecodedUiGpuInstance, index: number) => boolean): number {
        const index = instances.findIndex(matches);
        expect(index).not.toBe(-1);
        return index;
    }

    test("the built instances look like the CPU pass's fills, borders, caret, images, painters, lines and text, and every glyph's and slanted line's ink matches", () => {
        expect(new Set(instances.map(({kind}) => kind))).toEqual(new Set([UI_GPU_FILL, UI_GPU_ROUNDED_FILL, UI_GPU_OUTLINE, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_LINE]));
        indexOf(({kind, rect}) => kind === UI_GPU_FILL && rect.right - rect.left === 1);
        indexOf(({kind, color}) => kind === UI_GPU_ROUNDED_FILL && color.a < 1);
        indexOf(({kind, color}) => kind === UI_GPU_IMAGE && color.a < 1);
        const {pixels, ink, wireInk, alike} = lookAlikeReportOf(capture);
        expect([alike, pixels.exactMismatches, pixels.softPixels > 0, pixels.roundingPixels > 0]).toEqual([true, 0, true, true]);
        expect([ink.inkCells, ink.inkMismatches, ink.largestInkFraction]).toEqual([instances.filter(({kind}) => kind === UI_GPU_GLYPH).length, 0, 0]);
        expect([wireInk.inkCells, wireInk.inkMismatches]).toEqual([slantedWireRunsOf(drawn.words, drawn.count).length, 0]);
        expect(wireInk.inkCells).toBeGreaterThan(0);
    });

    test("a dropped, shifted, unclipped, misordered or miscoloured fill, border, glyph, image, painter or line fails", () => {
        const fill = indexOf(({kind}, index) => kind === UI_GPU_FILL && instances[index + 1]?.kind === UI_GPU_OUTLINE), clippedFill = indexOf(instance => instance.kind === UI_GPU_ROUNDED_FILL && cutByClip(instance));
        const glyph = indexOf(({kind}) => kind === UI_GPU_GLYPH), clippedGlyph = indexOf(instance => instance.kind === UI_GPU_GLYPH && cutByClip(instance));
        const image = indexOf(({kind}, index) => kind === UI_GPU_IMAGE && !capture.paintedInstances.has(index)), painter = indexOf((_, index) => capture.paintedInstances.has(index));
        const slanted = indexOf(line => isLine(line) && line.lineEnds.startX !== line.lineEnds.endX && line.lineEnds.startY !== line.lineEnds.endY);
        const clippedLine = indexOf(line => isLine(line) && line.rect.right > line.clip.right), wire = wireRunsOf(drawn.words, drawn.count).find(run => run.length > 1)!;
        const linesPanel = instances.findLastIndex(({kind}, index) => kind === UI_GPU_FILL && index < instances.findIndex(isLine));
        expect(unnoticed(capture, [
            ...Object.entries({fill, glyph, image, painter, slanted}).map(([name, index]): Mistake => [`dropped ${name}`, withoutInstance(drawn, index)]),
            ...Object.entries({fill, glyph, image, painter}).map(([name, index]): Mistake => [`shifted ${name}`, shifted(capture, index)]),
            ...Object.entries({clippedFill, clippedGlyph, clippedLine}).map(([name, index]): Mistake => [`unclipped ${name}`, withClip(drawn, index, WHOLE_FRAME)]),
            ...Object.entries({glyph, image}).map(([name, index]): Mistake => [`miscoloured ${name}`, withColor(drawn, index, WRONG_COLOR)]),
            ["border before its fill", withSwappedInstances(drawn, fill, fill + 1)],
            ["shifted wire", withLinesShifted(drawn, wire, 0, 1)],
            ["lines under their panel", withInstancesMovedToEnd(drawn, [linesPanel])],
        ])).toEqual([]);
        const dropped = lookAlikeReportOf(capture, withoutInstance(drawn, glyph));
        expect([dropped.pixels.exactMismatches > 0, dropped.ink.inkMismatches]).toEqual([true, 1]);
    });

    test("a canvas font's glyphs look like the CPU pass's, and a dropped or shifted one fails", () => {
        const font = capturedShapes(WITH_CANVAS_FONT), glyph = decodedInstances(font.instances.words, font.instances.count).findIndex(({kind}) => kind === UI_GPU_GLYPH);
        expect(lookAlikeReportOf(font).alike).toBe(true);
        expect(unnoticed(font, [["dropped", withoutInstance(font.instances, glyph)], ["shifted", shifted(font, glyph)]])).toEqual([]);
    });

    test("a world view beside text and an image under a popup with its own looks like the CPU pass's, and one dropped, shifted, unclipped or drawn over the popup fails", () => {
        const views = capturedWorldViewUnderPopup(), kinds = decodedInstances(views.instances.words, views.instances.count).map(({kind}) => kind), view = kinds.indexOf(UI_GPU_WORLD_VIEW);
        expect([kinds.filter(kind => kind === UI_GPU_WORLD_VIEW).length, lookAlikeReportOf(views).pixels.exactMismatches, lookAlikeReportOf(views).alike]).toEqual([1, 0, true]);
        expect(unnoticed(views, [
            ["dropped", withoutInstance(views.instances, view)], ["shifted", shifted(views, view)],
            ["unclipped", withClip(views.instances, view, WHOLE_FRAME)], ["over the popup", withInstancesMovedToEnd(views.instances, [view])],
        ])).toEqual([]);
    });
});

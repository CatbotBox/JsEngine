import {describe, expect, test} from "../../../engine/testing/harness";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {createSystems} from "../../../engine/core/createSystems";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {boxPaintOf, installUiBoxPaint} from "../../../engine/ui/boxPaint";
import {installUiCheckboxes} from "../../../engine/ui/checkbox";
import {UiButton} from "../../../engine/ui/controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../../../engine/ui/controls/uiButtonSystem";
import {UiButtonTheme} from "../../../engine/ui/controls/uiButtonTheme";
import {UiToggle} from "../../../engine/ui/controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../../../engine/ui/controls/uiToggleSystem";
import {UiImage} from "../../../engine/ui/node/uiImage";
import {UiOffset} from "../../../engine/ui/node/uiOffset";
import {UiSortOrder} from "../../../engine/ui/node/uiSortOrder";
import {UiWorldView} from "../../../engine/ui/node/uiWorldView";
import {RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import {World} from "../../../engine/core/world";
import type {Component, Entity, EntityManager} from "../../../engine/core";
import {Camera} from "../../../engine/rendering/camera";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {TextColor} from "../../../engine/rendering/textColor";
import {Children} from "../../../engine/translation/children";
import {Parent} from "../../../engine/translation/parent";
import type {UiBorderStyle} from "../../../engine/ui/layout/flexStyle";
import {UiFocus} from "../../../engine/ui/input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../../../engine/ui/input/uiInputSystems";
import {UiBox} from "../../../engine/ui/node/uiBox";
import {UiLayout} from "../../../engine/ui/node/uiLayout";
import {UiScale} from "../../../engine/ui/node/uiScale";
import {UiSize} from "../../../engine/ui/node/uiSize";
import {UiText} from "../../../engine/ui/node/uiText";
import {UiTextField} from "../../../engine/ui/textField/uiTextField";
import {BarGlyphCanvas} from "../../../engine/testing/barGlyphCanvas";
import {HostGlyphSource} from "../../../engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {installUiFontText} from "../../../engine/ui/font/uiFontTextSystem";
import {UiLines} from "../../../engine/ui/lines/uiLines";
import {MemoryPixelPresenter} from "../../pixels/memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import type {PixelFrame} from "../../pixels/pixelFrame";
import {installPixelsBackend} from "../../pixels/pixelsBackend";
import {PIXELS_UI_LINES_PASSES} from "../../pixels/uiLinesPixelPassSystem";
import {PIXELS_UI_PASSES} from "../../pixels/uiPixelPassSystem";
import {PIXELS_UI_TOGGLE_PASSES} from "../../pixels/pixelsUiTogglePasses";
import {PIXELS_UI_WORLD_VIEW_PASSES} from "../../pixels/uiWorldViewPixelPassSystem";
import {withClip, withColor, withInstancesMovedToEnd, withLinesShifted, withoutInstance, withRect, withSwappedInstances} from "../testing/uiGpuInstanceMutations";
import {compareInk} from "../testing/uiGpuGlyphLookAlike";
import {compareLookAlike, UI_LOOK_ALIKE_ROUNDING, UI_LOOK_ALIKE_TOLERANCE} from "../testing/uiGpuLookAlike";
import type {UiLookAlikeReport} from "../testing/uiGpuLookAlike";
import {decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuInstanceWords} from "../testing/uiGpuReferenceRaster";
import {captureUiGpuFrame, lookAlikeReportOf} from "../testing/uiGpuFrameCapture";
import type {UiGpuFrameCapture, UiGpuFrameReport} from "../testing/uiGpuFrameCapture";
import {slantedWireRunsOf, wireRunsOf} from "../testing/uiGpuLineLookAlike";
import {UI_GPU_FILL, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_LINE, UI_GPU_OUTLINE, UI_GPU_ROUNDED_FILL, UI_GPU_WORLD_VIEW, uiGpuColorOf} from "./uiGpuInstances";

const SIZE = {widthPx: 480, heightPx: 240};
const SETTLE_STEPS = 3;
const GAP_UNITS = 1;
const BOX_WIDTH_UNITS = 8, BOX_HEIGHT_UNITS = 3;
const CLIPPER_WIDTH_UNITS = 5, CLIPPER_HEIGHT_UNITS = 2;
const CLIPPED_WIDTH_UNITS = 12, CLIPPED_HEIGHT_UNITS = 4;
const SCALED_WIDTH_UNITS = 6, SCALED_HEIGHT_UNITS = 2;
const FIELD_WIDTH_UNITS = 6;
const ZOOMED = 1.5;
const ROUNDED = 1;
const MORE_ROUNDED = 2;
const SQUARE = 0;
const SHIFT_PX = 1;
const CARET_WIDTH_PX = 1;
const TINY_SIDE_PX = 10;
const WITHIN_THRESHOLD = UI_LOOK_ALIKE_TOLERANCE.channelThreshold;
const OVER_THRESHOLD = UI_LOOK_ALIKE_TOLERANCE.channelThreshold + 1;
const SOFT = 1;
const RED_ONLY: readonly number[] = [CHANNEL_MAX, 0, 0];
const GREEN_BYTE = 1, BLUE_BYTE = 2;
const SMALLEST_DIFFERENCE = 1;
const ONE_PIXEL = 1;
const NOT_FOUND = -1;
const FIELD_TEXT = "ab";
const LABEL_TEXT = "Hello, 42";
const CLIPPED_TEXT = "clipped text";
const ZOOMED_TEXT = "zoom";
const FONT_SIZE_ROWS = 0.75;
const WRONG_RGB = 0x123456;
const ALPHA_BYTE = 3;
const FAINT_LEVEL = 100;
const CLIPS = true;
const SHOWS_OVERFLOW = false;
const ROUNDING = UI_LOOK_ALIKE_ROUNDING;
const WITHIN_ROUNDING = UI_LOOK_ALIKE_TOLERANCE.roundingThreshold;
const PAINT_WIDTH_UNITS = 7, PAINT_HEIGHT_UNITS = 2;
const IMAGE_WIDTH_UNITS = 5, IMAGE_HEIGHT_UNITS = 2;
const HALF_OPACITY = 0.5;
const IMAGE_OPACITY = 0.6;
const THICK_PX = 2;
const TINT_RGB = 0xe0a84a;
const PAINT_FILL_RGB = 0x2a6f97, PAINT_LINE_RGB = 0xf0c808;
const TOGGLE_LABEL = "Log";
const CHECKED = true, UNCHECKED = false;
const LINES_PANEL_UNITS = {width: 12, height: 4};
const LINES_UNITS = {width: 16, height: 4};
const THIN = 1, MEDIUM = 2, THICK = 3;
const ICON_SIZE = {x: 3, y: 2};
const ICON_TEXELS: readonly (readonly number[])[] = [
    [CHANNEL_MAX, 0, 0, CHANNEL_MAX], [0, CHANNEL_MAX, 0, 128], [0, 0, CHANNEL_MAX, CHANNEL_MAX],
    [200, 200, 200, 0], [40, 80, 120, CHANNEL_MAX], [CHANNEL_MAX, CHANNEL_MAX, CHANNEL_MAX, 64],
];

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function layout(direction: "row" | "column", clip: boolean = SHOWS_OVERFLOW): UiLayout {
    const component = new UiLayout();
    component.direction = direction;
    component.align = "start";
    component.gap = GAP_UNITS;
    component.paddingLeft = GAP_UNITS;
    component.paddingTop = GAP_UNITS;
    component.clip = clip;
    return component;
}

function unpaddedColumn(): UiLayout {
    const component = new UiLayout();
    component.direction = "column";
    component.align = "start";
    return component;
}

function unpaddedRow(): UiLayout {
    return Object.assign(unpaddedColumn(), {direction: "row", gap: GAP_UNITS});
}

function fixedSize(width: number, height: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.heightMode = "fixed";
    size.width = width;
    size.height = height;
    return size;
}

function box(background: TextColor, border: UiBorderStyle, borderColor: TextColor, cornerRadius: number): UiBox {
    const component = new UiBox();
    component.background = background;
    component.border = border;
    component.borderColor = borderColor;
    component.cornerRadius = cornerRadius;
    return component;
}

function label(value: string, foreground: TextColor): UiText {
    return Object.assign(new UiText(), {text: value, foreground});
}

function entity(entityManager: EntityManager, name: string, components: readonly Component[]): Entity {
    return entityManager.createEntity(name, [...components]);
}

function buildShapes(world: World): void {
    const em = world.entityManager;
    createSystems(world, UI_INPUT_SYSTEMS);
    const root = entity(em, "root", [layout("row")]);
    const boxes = entity(em, "boxes", [layout("column")]);
    const others = entity(em, "others", [layout("column")]);
    attach(em, boxes, [
        entity(em, "square", [fixedSize(BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS), box(TextColor.BLUE, "single", TextColor.BRIGHT_WHITE, SQUARE)]),
        entity(em, "double", [fixedSize(BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS), box(TextColor.GREEN, "double", TextColor.BRIGHT_WHITE, ROUNDED)]),
        entity(em, "thick", [fixedSize(BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS), box(TextColor.RED, "thick", TextColor.YELLOW, MORE_ROUNDED)]),
    ]);
    const clipper = entity(em, "clipper", [layout("column", CLIPS), fixedSize(CLIPPER_WIDTH_UNITS, CLIPPER_HEIGHT_UNITS)]);
    attach(em, clipper, [entity(em, "clipped", [fixedSize(CLIPPED_WIDTH_UNITS, CLIPPED_HEIGHT_UNITS), box(TextColor.CYAN, "single", TextColor.BRIGHT_WHITE, ROUNDED)])]);
    const zoom = new UiScale();
    zoom.scale = ZOOMED;
    const zoomed = entity(em, "zoomed", [zoom, layout("column")]);
    attach(em, zoomed, [
        entity(em, "scaled", [fixedSize(SCALED_WIDTH_UNITS, SCALED_HEIGHT_UNITS), box(TextColor.MAGENTA, "single", TextColor.BRIGHT_WHITE, ROUNDED)]),
        entity(em, "zoomed label", [label(ZOOMED_TEXT, TextColor.BRIGHT_GREEN)]),
    ]);
    const textField = new UiTextField();
    textField.text = FIELD_TEXT;
    textField.caretColor = TextColor.BRIGHT_YELLOW;
    textField.selectOnFocus = false;
    const field = entity(em, "field", [textField, fixedSize(FIELD_WIDTH_UNITS, BOX_HEIGHT_UNITS)]);
    attach(em, others, [clipper, zoomed, field]);
    const texts = entity(em, "texts", [layout("column")]);
    const textClipper = entity(em, "text clipper", [layout("column", CLIPS), fixedSize(CLIPPER_WIDTH_UNITS, CLIPPER_HEIGHT_UNITS)]);
    const textZoom = new UiScale();
    textZoom.scale = ZOOMED;
    const zoomedText = entity(em, "zoomed text", [textZoom, unpaddedColumn()]);
    attach(em, zoomedText, [entity(em, "clipped label", [label(CLIPPED_TEXT, TextColor.BRIGHT_YELLOW)])]);
    attach(em, textClipper, [zoomedText]);
    attach(em, texts, [entity(em, "label", [label(LABEL_TEXT, TextColor.BRIGHT_WHITE)]), textClipper, buildLines(world)]);
    const painted = buildPainted(world);
    attach(em, root, [boxes, others, texts, painted]);
    world.resources.getOrCreate(UiFocus).focus(field);
}

function buildLines(world: World): Entity {
    const em = world.entityManager, lines = new UiLines();
    lines.line(0.5, 0.25, 9.5, 0.25, TextColor.BRIGHT_WHITE, THIN);
    lines.line(1, 0.75, 1, 3.5, TextColor.YELLOW, THICK);
    lines.polyline([2, 4, 6, 9, 14], [1, 3.4, 1.3, 3.8, 2.1], TextColor.BRIGHT_CYAN, MEDIUM);
    lines.line(3, 3.8, 8, 0.2, TextColor.BRIGHT_MAGENTA, THICK);
    const panel = entity(em, "lines panel", [Object.assign(unpaddedColumn(), {clip: CLIPS}), fixedSize(LINES_PANEL_UNITS.width, LINES_PANEL_UNITS.height), box(TextColor.BLUE, "none", TextColor.DEFAULT, SQUARE)]);
    attach(em, panel, [entity(em, "lines", [lines, fixedSize(LINES_UNITS.width, LINES_UNITS.height)])]);
    return panel;
}

function icon(): SpriteImage {
    return SpriteImage.fromPixels(ICON_SIZE.x, ICON_SIZE.y, new Uint8Array(ICON_TEXELS.flat()));
}

function image(fields: Partial<UiImage>): UiImage {
    return Object.assign(new UiImage(), {image: icon()}, fields);
}

function toggle(on: boolean): Component[] {
    return [Object.assign(new UiToggle(), {on, look: "checkbox"}), Object.assign(new UiButton(), {border: "none", paddingX: 0}), label(TOGGLE_LABEL, TextColor.BRIGHT_WHITE)];
}

function buildPainted(world: World): Entity {
    const em = world.entityManager;
    installUiBoxPaint(world, []);
    createSystems(world, [...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS]);
    world.resources.insert(new UiButtonTheme());
    installUiCheckboxes(world);
    const painted = entity(em, "painted", [layout("column")]);
    const icons = entity(em, "icons", [unpaddedRow()]), toggles = entity(em, "toggles", [unpaddedRow()]);
    attach(em, painted, [
        entity(em, "translucent paint", [fixedSize(PAINT_WIDTH_UNITS, PAINT_HEIGHT_UNITS), box(TextColor.DEFAULT, "none", TextColor.DEFAULT, ROUNDED),
            boxPaintOf({fillColor: TextColor.packedRgb(PAINT_FILL_RGB), fillOpacity: HALF_OPACITY, hairlineEdges: "all", hairlineColor: TextColor.packedRgb(PAINT_LINE_RGB)})]),
        entity(em, "edge paint", [fixedSize(PAINT_WIDTH_UNITS, PAINT_HEIGHT_UNITS),
            boxPaintOf({fillColor: TextColor.packedRgb(PAINT_FILL_RGB), hairlineEdges: "bottom", hairlinePx: THICK_PX, hairlineColor: TextColor.packedRgb(PAINT_LINE_RGB)})]),
        icons,
        toggles,
    ]);
    attach(em, icons, [
        entity(em, "stretched icon", [image({tint: TINT_RGB, fit: "stretch"}), fixedSize(IMAGE_WIDTH_UNITS, IMAGE_HEIGHT_UNITS)]),
        entity(em, "faded icon", [image({opacity: IMAGE_OPACITY})]),
    ]);
    attach(em, toggles, [entity(em, "checked", toggle(CHECKED)), entity(em, "unchecked", toggle(UNCHECKED))]);
    return painted;
}

const CELL_TEXT = "cell text";
const FONT_TEXT = "font text";
const VIEW_PANEL_UNITS = {width: 16, height: 10};
const VIEW_UNITS = {width: 20, height: 5};
const VIEW_PIXEL_SCALE = 2;
const VIEW_FRAME_SIZE = {widthPx: 80, heightPx: 40};
const VIEW_RED_STEP = 3, VIEW_GREEN_STEP = 5, VIEW_BLUE_BYTE = 0x80;
const FRAME_UNIT_WIDTH_PX = 8, FRAME_UNIT_HEIGHT_PX = 16;
const POPUP_AT = {x: 4, y: 3};
const POPUP_UNITS = {width: 10, height: 6};
const POPUP_SORT_ORDER = 1;
const UNDER_POPUP_TEXT = "under the popup";
const POPUP_TEXT = "menu item";
const UNDER_ICON_UNITS = {width: 5, height: 2};

function captured(text: string = CELL_TEXT): UiGpuFrameCapture {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, [...PIXELS_UI_PASSES, ...PIXELS_UI_TOGGLE_PASSES, ...PIXELS_UI_LINES_PASSES]);
    if (text === FONT_TEXT) {
        world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
        installUiFontText(world, {family: "Fake Sans", sizeRows: FONT_SIZE_ROWS});
    }
    world.entityManager.createEntity("camera", [new Camera()]);
    buildShapes(world);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return captureUiGpuFrame(world);
}

function viewFrame(): PixelFrame {
    const {widthPx, heightPx} = VIEW_FRAME_SIZE, rgba = new Uint8ClampedArray(widthPx * heightPx * RGBA_BYTES_PER_PIXEL);
    for (let y = 0; y < heightPx; y++) {
        for (let x = 0; x < widthPx; x++) {
            const at = (y * widthPx + x) * RGBA_BYTES_PER_PIXEL;
            rgba.set([x * VIEW_RED_STEP, y * VIEW_GREEN_STEP, VIEW_BLUE_BYTE, CHANNEL_MAX], at);
        }
    }
    return {widthPx, heightPx, rgba, pixelsPerScreenUnitX: FRAME_UNIT_WIDTH_PX, pixelsPerScreenUnitY: FRAME_UNIT_HEIGHT_PX};
}

function buildWorldViewUnderPopup(world: World): void {
    const em = world.entityManager, source = new RecordingWorldViewSource();
    source.present(viewFrame());
    const root = entity(em, "root", [unpaddedColumn()]);
    const panel = entity(em, "view panel", [Object.assign(unpaddedColumn(), {clip: CLIPS}), fixedSize(VIEW_PANEL_UNITS.width, VIEW_PANEL_UNITS.height), box(TextColor.BLUE, "none", TextColor.DEFAULT, SQUARE)]);
    attach(em, panel, [
        entity(em, "view", [Object.assign(new UiWorldView(), {source, pixelScale: VIEW_PIXEL_SCALE}), fixedSize(VIEW_UNITS.width, VIEW_UNITS.height)]),
        entity(em, "label under the popup", [label(UNDER_POPUP_TEXT, TextColor.BRIGHT_WHITE)]),
        entity(em, "icon under the popup", [image({fit: "stretch"}), fixedSize(UNDER_ICON_UNITS.width, UNDER_ICON_UNITS.height)]),
    ]);
    attach(em, root, [panel]);
    const popup = entity(em, "popup", [
        Object.assign(new UiSortOrder(), {order: POPUP_SORT_ORDER}), Object.assign(new UiOffset(), POPUP_AT), unpaddedColumn(),
        fixedSize(POPUP_UNITS.width, POPUP_UNITS.height), box(TextColor.RED, "single", TextColor.BRIGHT_WHITE, SQUARE),
    ]);
    attach(em, popup, [entity(em, "menu item", [label(POPUP_TEXT, TextColor.BRIGHT_YELLOW)]), entity(em, "menu icon", [image({})])]);
}

function capturedWorldView(): UiGpuFrameCapture {
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, new MemoryPixelPresenter(SIZE), [...PIXELS_UI_PASSES, ...PIXELS_UI_WORLD_VIEW_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    buildWorldViewUnderPopup(world);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return captureUiGpuFrame(world);
}

function decoded(instances: UiGpuInstanceWords): DecodedUiGpuInstance[] {
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function compared(capture: UiGpuFrameCapture, instances: UiGpuInstanceWords = capture.instances): UiGpuFrameReport {
    return lookAlikeReportOf(capture, instances);
}

function cutByClip({rect, clip}: DecodedUiGpuInstance): boolean {
    return rect.left < clip.left || rect.top < clip.top || rect.right > clip.right || rect.bottom > clip.bottom;
}

function firstGlyph(instances: readonly DecodedUiGpuInstance[], clipped: boolean = SHOWS_OVERFLOW): number {
    return instances.findIndex(instance => instance.kind === UI_GPU_GLYPH && (!clipped || cutByClip(instance)));
}

function diffRgbAt(report: UiLookAlikeReport, x: number, y: number): number[] {
    const index = (y * SIZE.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return [report.diff[index], report.diff[index + GREEN_BYTE], report.diff[index + BLUE_BYTE]];
}

function firstSquareFillWithOutline(instances: readonly DecodedUiGpuInstance[]): number {
    return instances.findIndex((instance, index) => instance.kind === UI_GPU_FILL && instances[index + 1]?.kind === UI_GPU_OUTLINE);
}

function firstImage(capture: UiGpuFrameCapture, instances: readonly DecodedUiGpuInstance[]): number {
    return instances.findIndex((instance, index) => instance.kind === UI_GPU_IMAGE && !capture.paintedInstances.has(index));
}

function firstPainted(capture: UiGpuFrameCapture, instances: readonly DecodedUiGpuInstance[]): number {
    return instances.findIndex((_, index) => capture.paintedInstances.has(index));
}

function isLine(instance: DecodedUiGpuInstance): boolean {
    return instance.kind === UI_GPU_LINE;
}

function isSlanted({lineEnds}: DecodedUiGpuInstance): boolean {
    return lineEnds.startX !== lineEnds.endX && lineEnds.startY !== lineEnds.endY;
}

function linesPanelFill(instances: readonly DecodedUiGpuInstance[]): number {
    const firstLine = instances.findIndex(isLine);
    return instances.findLastIndex((instance, index) => index < firstLine && instance.kind === UI_GPU_FILL && instance.rect.left <= instances[firstLine].clip.left && instance.rect.right >= instances[firstLine].clip.right);
}

function firstClipped(instances: readonly DecodedUiGpuInstance[]): number {
    return instances.findIndex(instance => instance.kind === UI_GPU_ROUNDED_FILL && instance.rect.right > instance.clip.right);
}

describe("the gpu UI look-alike comparison", () => {
    const capture = captured();
    const instances = decoded(capture.instances);

    test("the scene has square and rounded fills, outlines, glyphs, images, painter textures, a clipped box and label and a caret", () => {
        const kinds = new Set(instances.map(instance => instance.kind));
        expect([...kinds].sort()).toEqual([UI_GPU_FILL, UI_GPU_ROUNDED_FILL, UI_GPU_OUTLINE, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_LINE]);
        const lines = instances.filter(isLine);
        expect([...new Set(lines.map(line => line.thicknessPx))].sort()).toEqual([THIN, MEDIUM, THICK]);
        expect([lines.some(isSlanted), lines.some(line => line.rect.right > line.clip.right), linesPanelFill(instances)].includes(false)).toBe(false);
        expect(linesPanelFill(instances)).not.toBe(NOT_FOUND);
        expect([firstImage(capture, instances), firstPainted(capture, instances)].includes(NOT_FOUND)).toBe(false);
        expect(instances.some(instance => instance.kind === UI_GPU_ROUNDED_FILL && instance.color.a < 1)).toBe(true);
        expect(instances.some(instance => instance.kind === UI_GPU_IMAGE && instance.color.a < 1)).toBe(true);
        expect(firstGlyph(instances, CLIPS)).not.toBe(NOT_FOUND);
        expect(firstClipped(instances)).not.toBe(NOT_FOUND);
        expect(instances.some(instance => instance.kind === UI_GPU_FILL && instance.rect.right - instance.rect.left === CARET_WIDTH_PX)).toBe(true);
    });

    test("the reference raster of the built instances looks like the CPU pass's fills, borders, caret and text, and every glyph's ink matches", () => {
        const report = compared(capture);
        expect(report.pixels.exactMismatches).toBe(0);
        expect(report.pixels.softPixels).toBeGreaterThan(0);
        expect(report.pixels.roundingPixels).toBeGreaterThan(0);
        expect(report.pixels.largestRoundingDifference).not.toBeGreaterThan(WITHIN_ROUNDING);
        expect(report.pixels.softOverThreshold).not.toBeGreaterThan(report.pixels.softBudget);
        expect(report.ink.inkCells).toBe(instances.filter(instance => instance.kind === UI_GPU_GLYPH).length);
        expect([report.ink.inkMismatches, report.ink.largestInkFraction]).toEqual([0, 0]);
        expect(report.wireInk.inkCells).toBe(slantedWireRunsOf(capture.instances.words, capture.instances.count).length);
        expect(report.wireInk.inkCells).toBeGreaterThan(0);
        expect(report.wireInk.inkMismatches).toBe(0);
        expect(report.alike).toBe(true);
    });

    test("a dropped line segment, a line shifted by a pixel or drawn without its clip, and lines drawn under the fill they cross, fail", () => {
        const slanted = instances.findIndex(instance => isLine(instance) && isSlanted(instance));
        const clipped = instances.findIndex(instance => isLine(instance) && instance.rect.right > instance.clip.right);
        const shiftedWire = wireRunsOf(capture.instances.words, capture.instances.count).find(run => run.length > 1)!;
        const frame = {left: 0, top: 0, right: SIZE.widthPx, bottom: SIZE.heightPx};
        const dropped = compared(capture, withoutInstance(capture.instances, slanted));
        expect([dropped.alike, dropped.pixels.exactMismatches > 0]).toEqual([false, true]);
        const shifted = compared(capture, withLinesShifted(capture.instances, shiftedWire, 0, ONE_PIXEL));
        expect([shifted.alike, shifted.pixels.exactMismatches > 0]).toEqual([false, true]);
        const unclipped = compared(capture, withClip(capture.instances, clipped, frame));
        expect([unclipped.alike, unclipped.pixels.exactMismatches > 0]).toEqual([false, true]);
        const under = compared(capture, withInstancesMovedToEnd(capture.instances, [linesPanelFill(instances)]));
        expect([under.alike, under.wireInk.inkMismatches > 0]).toEqual([false, true]);
    });

    test("a fill shifted by one pixel fails, and the diff marks the shifted edge", () => {
        const index = firstSquareFillWithOutline(instances);
        const rect = instances[index].rect;
        const report = compared(capture, withRect(capture.instances, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX}));
        expect(report.alike).toBe(false);
        expect(report.pixels.exactMismatches).toBeGreaterThan(0);
        expect(diffRgbAt(report.pixels, rect.left, rect.top)).toEqual([...RED_ONLY]);
    });

    test("a dropped fill fails", () => {
        const report = compared(capture, withoutInstance(capture.instances, firstSquareFillWithOutline(instances)));
        expect(report.alike).toBe(false);
    });

    test("a border drawn before its fill fails", () => {
        const index = firstSquareFillWithOutline(instances);
        const report = compared(capture, withSwappedInstances(capture.instances, index, index + 1));
        expect(report.alike).toBe(false);
    });

    test("a clipped fill drawn without its clip fails", () => {
        const report = compared(capture, withClip(capture.instances, firstClipped(instances), {left: 0, top: 0, right: SIZE.widthPx, bottom: SIZE.heightPx}));
        expect(report.alike).toBe(false);
    });

    test("a dropped glyph fails on its pixels and on its ink", () => {
        const report = compared(capture, withoutInstance(capture.instances, firstGlyph(instances)));
        expect([report.alike, report.pixels.exactMismatches > 0, report.ink.inkMismatches]).toEqual([false, true, 1]);
    });

    test("a glyph shifted by one pixel fails", () => {
        const index = firstGlyph(instances), rect = instances[index].rect;
        const report = compared(capture, withRect(capture.instances, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX}));
        expect([report.alike, report.pixels.exactMismatches > 0]).toEqual([false, true]);
    });

    test("a glyph in the wrong colour fails", () => {
        const report = compared(capture, withColor(capture.instances, firstGlyph(instances), uiGpuColorOf(WRONG_RGB, CHANNEL_MAX)));
        expect([report.alike, report.pixels.exactMismatches > 0]).toEqual([false, true]);
    });

    test("a dropped image or painter texture, or an image in the wrong tint, fails", () => {
        const dropImage = compared(capture, withoutInstance(capture.instances, firstImage(capture, instances)));
        const dropPainted = compared(capture, withoutInstance(capture.instances, firstPainted(capture, instances)));
        const retinted = compared(capture, withColor(capture.instances, firstImage(capture, instances), uiGpuColorOf(WRONG_RGB, CHANNEL_MAX)));
        expect([dropImage.alike, dropPainted.alike, retinted.alike]).toEqual([false, false, false]);
        expect([dropImage.pixels.exactMismatches > 0, dropPainted.pixels.exactMismatches > 0]).toEqual([true, true]);
    });

    test("an image or painter texture shifted by one pixel fails", () => {
        for (const index of [firstImage(capture, instances), firstPainted(capture, instances)]) {
            const rect = instances[index].rect;
            expect(compared(capture, withRect(capture.instances, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX})).alike).toBe(false);
        }
    });

    test("a clipped glyph drawn without its clip fails", () => {
        const report = compared(capture, withClip(capture.instances, firstGlyph(instances, CLIPS), {left: 0, top: 0, right: SIZE.widthPx, bottom: SIZE.heightPx}));
        expect([report.alike, report.pixels.exactMismatches > 0]).toEqual([false, true]);
    });
});

describe("the gpu UI look-alike comparison with a canvas font", () => {
    const capture = captured(FONT_TEXT);
    const instances = decoded(capture.instances);

    test("the font's glyphs look like the CPU pass's, with matching ink, and a dropped or shifted glyph fails", () => {
        expect(firstGlyph(instances)).not.toBe(NOT_FOUND);
        expect(compared(capture).alike).toBe(true);
        const index = firstGlyph(instances), rect = instances[index].rect;
        expect(compared(capture, withoutInstance(capture.instances, index)).alike).toBe(false);
        expect(compared(capture, withRect(capture.instances, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX})).alike).toBe(false);
    });
});

describe("the gpu UI look-alike comparison with a world view under a popup", () => {
    const capture = capturedWorldView();
    const instances = decoded(capture.instances);
    const view = instances.findIndex(instance => instance.kind === UI_GPU_WORLD_VIEW);
    const popupFill = instances.findIndex(instance => instance.kind === UI_GPU_FILL && instance.rect.left === POPUP_AT.x * FRAME_UNIT_WIDTH_PX && instance.rect.top === POPUP_AT.y * FRAME_UNIT_HEIGHT_PX);

    test("the world view is one instance over its frame's scaled extent, clipped by its panel, after the panel's text and image and before the popup with its own", () => {
        expect(instances.filter(instance => instance.kind === UI_GPU_WORLD_VIEW).length).toBe(1);
        expect([instances[view].rect, instances[view].clip]).toEqual([
            {left: 0, top: 0, right: VIEW_FRAME_SIZE.widthPx * VIEW_PIXEL_SCALE, bottom: VIEW_FRAME_SIZE.heightPx * VIEW_PIXEL_SCALE},
            {left: 0, top: 0, right: VIEW_PANEL_UNITS.width * FRAME_UNIT_WIDTH_PX, bottom: VIEW_UNITS.height * FRAME_UNIT_HEIGHT_PX},
        ]);
        expect(capture.instances.textures[view]?.sizeX).toBe(VIEW_FRAME_SIZE.widthPx);
        expect(popupFill).toBeGreaterThan(view);
        const kindsOf = (from: number, to: number): Set<number> => new Set(instances.slice(from, to).map(instance => instance.kind));
        expect([kindsOf(view, popupFill).has(UI_GPU_GLYPH), kindsOf(view, popupFill).has(UI_GPU_IMAGE)]).toEqual([true, true]);
        expect([kindsOf(popupFill, instances.length).has(UI_GPU_GLYPH), kindsOf(popupFill, instances.length).has(UI_GPU_IMAGE)]).toEqual([true, true]);
    });

    test("the reference raster of the world view, the text and image beside it and the popup over all three looks like the CPU pass's", () => {
        const report = compared(capture);
        expect([report.pixels.exactMismatches, report.alike]).toEqual([0, true]);
    });

    test("a world view dropped, shifted by a pixel, drawn without its clip or drawn after the popup over it fails", () => {
        const rect = instances[view].rect;
        const frame = {left: 0, top: 0, right: SIZE.widthPx, bottom: SIZE.heightPx};
        const reports = [
            compared(capture, withoutInstance(capture.instances, view)),
            compared(capture, withRect(capture.instances, view, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX})),
            compared(capture, withClip(capture.instances, view, frame)),
            compared(capture, withInstancesMovedToEnd(capture.instances, [view])),
        ];
        expect(reports.map(report => [report.alike, report.pixels.exactMismatches > 0])).toEqual(reports.map(() => [false, true]));
    });
});

describe("compareLookAlike", () => {
    const pixels = TINY_SIDE_PX * TINY_SIDE_PX;
    const budget = Math.floor(UI_LOOK_ALIKE_TOLERANCE.budgetFraction * pixels);

    function reportWithSoftDifferences(differences: readonly number[]): UiLookAlikeReport {
        const expected = new Uint8Array(pixels * RGBA_BYTES_PER_PIXEL), actual = new Uint8Array(expected.length), mask = new Uint8Array(pixels);
        differences.forEach((difference, pixel) => {
            mask[pixel] = SOFT;
            actual[pixel * RGBA_BYTES_PER_PIXEL] = difference;
        });
        return compareLookAlike(expected, actual, TINY_SIDE_PX, TINY_SIDE_PX, mask);
    }

    test("soft pixels may differ up to the threshold, and past it up to the budget", () => {
        expect(reportWithSoftDifferences([WITHIN_THRESHOLD, WITHIN_THRESHOLD]).alike).toBe(true);
        const withinBudget = reportWithSoftDifferences(Array.from({length: budget}, () => OVER_THRESHOLD));
        expect([withinBudget.softOverThreshold, withinBudget.alike]).toEqual([budget, true]);
        const overBudget = reportWithSoftDifferences(Array.from({length: budget + 1}, () => OVER_THRESHOLD));
        expect([overBudget.softOverThreshold, overBudget.largestSoftDifference, overBudget.alike]).toEqual([budget + 1, OVER_THRESHOLD, false]);
    });

    test("rounding pixels may differ up to the rounding threshold and no further, without a budget", () => {
        const expected = new Uint8Array(pixels * RGBA_BYTES_PER_PIXEL), actual = new Uint8Array(expected.length), mask = new Uint8Array(pixels).fill(ROUNDING);
        actual[0] = WITHIN_ROUNDING;
        const within = compareLookAlike(expected, actual, TINY_SIDE_PX, TINY_SIDE_PX, mask);
        expect([within.roundingPixels, within.roundingDiffering, within.largestRoundingDifference, within.alike]).toEqual([pixels, ONE_PIXEL, WITHIN_ROUNDING, true]);
        actual[RGBA_BYTES_PER_PIXEL] = WITHIN_ROUNDING + 1;
        const beyond = compareLookAlike(expected, actual, TINY_SIDE_PX, TINY_SIDE_PX, mask);
        expect([beyond.exactMismatches, beyond.alike]).toEqual([ONE_PIXEL, false]);
    });

    test("any difference outside the soft mask fails", () => {
        const expected = new Uint8Array(pixels * RGBA_BYTES_PER_PIXEL), actual = new Uint8Array(expected.length);
        actual[BLUE_BYTE] = SMALLEST_DIFFERENCE;
        const report = compareLookAlike(expected, actual, TINY_SIDE_PX, TINY_SIDE_PX, new Uint8Array(pixels));
        expect([report.exactMismatches, report.alike]).toEqual([ONE_PIXEL, false]);
    });
});

describe("compareInk", () => {
    const pixels = TINY_SIDE_PX * TINY_SIDE_PX;
    const cell = {left: 0, top: 0, right: TINY_SIDE_PX, bottom: TINY_SIDE_PX};
    const background = new Uint8Array(pixels * RGBA_BYTES_PER_PIXEL);

    function grey(inkedPixels: number, level: number = CHANNEL_MAX): Uint8Array {
        const rgba = new Uint8Array(pixels * RGBA_BYTES_PER_PIXEL);
        for (let pixel = 0; pixel < inkedPixels; pixel++) rgba.fill(level, pixel * RGBA_BYTES_PER_PIXEL, pixel * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE);
        return rgba;
    }

    test("a cell's ink may differ by up to the ink fraction, a missing glyph's may not, and cells with almost no ink on either side are skipped", () => {
        const inked = Math.round(pixels / 2);
        const within = Math.round(inked * (1 - UI_LOOK_ALIKE_TOLERANCE.inkFraction / 2));
        const beyond = Math.round(inked * (1 - 2 * UI_LOOK_ALIKE_TOLERANCE.inkFraction));
        expect(compareInk(grey(inked), grey(within), background, [cell], TINY_SIDE_PX).inkMismatches).toBe(0);
        expect(compareInk(grey(inked), grey(beyond), background, [cell], TINY_SIDE_PX).inkMismatches).toBe(1);
        expect(compareInk(grey(inked), grey(0), background, [cell], TINY_SIDE_PX)).toEqual({inkCells: 1, inkMismatches: 1, largestInkFraction: 1});
        expect(compareInk(grey(1, FAINT_LEVEL), grey(0), background, [cell], TINY_SIDE_PX).inkMismatches).toBe(0);
    });
});

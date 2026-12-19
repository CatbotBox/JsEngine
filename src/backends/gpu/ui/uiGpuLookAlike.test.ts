import {describe, expect, test} from "../../../engine/testing/harness";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {createSystems} from "../../../engine/core/createSystems";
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
import {UiTextField} from "../../../engine/ui/textField/uiTextField";
import {MemoryPixelPresenter} from "../../pixels/memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {installPixelsBackend} from "../../pixels/pixelsBackend";
import {PIXELS_UI_PASSES} from "../../pixels/pixelsUiPasses";
import {withClip, withoutInstance, withRect, withSwappedInstances} from "../testing/uiGpuInstanceMutations";
import type {UiGpuInstanceWords} from "../testing/uiGpuInstanceMutations";
import {compareLookAlike, softCornerMaskOf, UI_LOOK_ALIKE_TOLERANCE} from "../testing/uiGpuLookAlike";
import type {UiLookAlikeReport} from "../testing/uiGpuLookAlike";
import {decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {captureUiShapes, referenceImageOf} from "../testing/uiGpuShapeCapture";
import type {UiGpuShapeCapture} from "../testing/uiGpuShapeCapture";
import {UI_GPU_FILL, UI_GPU_OUTLINE, UI_GPU_ROUNDED_FILL} from "./uiGpuInstances";

const SIZE = {widthPx: 320, heightPx: 240};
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
const CLIPS = true;
const SHOWS_OVERFLOW = false;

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

function entity(entityManager: EntityManager, name: string, components: readonly Component[]): Entity {
    return entityManager.createEntity(name, [...components]);
}

function buildShapes(world: World): void {
    const em = world.entityManager;
    createSystems(world, UI_INPUT_SYSTEMS);
    const root = entity(em, "root", [layout("row")]);
    const boxes = entity(em, "boxes", [layout("column")]);
    const others = entity(em, "others", [layout("column")]);
    attach(em, root, [boxes, others]);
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
    attach(em, zoomed, [entity(em, "scaled", [fixedSize(SCALED_WIDTH_UNITS, SCALED_HEIGHT_UNITS), box(TextColor.MAGENTA, "single", TextColor.BRIGHT_WHITE, ROUNDED)])]);
    const textField = new UiTextField();
    textField.text = FIELD_TEXT;
    textField.caretColor = TextColor.BRIGHT_YELLOW;
    textField.selectOnFocus = false;
    const field = entity(em, "field", [textField, fixedSize(FIELD_WIDTH_UNITS, BOX_HEIGHT_UNITS)]);
    attach(em, others, [clipper, zoomed, field]);
    world.resources.getOrCreate(UiFocus).focus(field);
}

function captured(): UiGpuShapeCapture {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
    world.entityManager.createEntity("camera", [new Camera()]);
    buildShapes(world);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return captureUiShapes(world);
}

function decoded(instances: UiGpuInstanceWords): DecodedUiGpuInstance[] {
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function compared(capture: UiGpuShapeCapture, instances: UiGpuInstanceWords = capture.instances): UiLookAlikeReport {
    const mask = softCornerMaskOf(instances.words, instances.count, capture.widthPx, capture.heightPx, UI_LOOK_ALIKE_TOLERANCE.edgeBandPx);
    return compareLookAlike(capture.expected, referenceImageOf(capture, instances), capture.widthPx, capture.heightPx, mask);
}

function diffRgbAt(report: UiLookAlikeReport, x: number, y: number): number[] {
    const index = (y * SIZE.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return [report.diff[index], report.diff[index + GREEN_BYTE], report.diff[index + BLUE_BYTE]];
}

function firstSquareFillWithOutline(instances: readonly DecodedUiGpuInstance[]): number {
    return instances.findIndex((instance, index) => instance.kind === UI_GPU_FILL && instances[index + 1]?.kind === UI_GPU_OUTLINE);
}

function firstClipped(instances: readonly DecodedUiGpuInstance[]): number {
    return instances.findIndex(instance => instance.kind === UI_GPU_ROUNDED_FILL && instance.rect.right > instance.clip.right);
}

describe("the gpu UI look-alike comparison", () => {
    const capture = captured();
    const instances = decoded(capture.instances);

    test("the scene has square and rounded fills, outlines, a clipped box and a caret", () => {
        const kinds = new Set(instances.map(instance => instance.kind));
        expect([...kinds].sort()).toEqual([UI_GPU_FILL, UI_GPU_ROUNDED_FILL, UI_GPU_OUTLINE]);
        expect(firstClipped(instances)).not.toBe(NOT_FOUND);
        expect(instances.some(instance => instance.kind === UI_GPU_FILL && instance.rect.right - instance.rect.left === CARET_WIDTH_PX)).toBe(true);
    });

    test("the reference raster of the built instances looks like the CPU pass's fills, borders and caret", () => {
        const report = compared(capture);
        expect(report.exactMismatches).toBe(0);
        expect(report.softPixels).toBeGreaterThan(0);
        expect(report.softOverThreshold).not.toBeGreaterThan(report.softBudget);
        expect(report.alike).toBe(true);
    });

    test("a fill shifted by one pixel fails, and the diff marks the shifted edge", () => {
        const index = firstSquareFillWithOutline(instances);
        const rect = instances[index].rect;
        const report = compared(capture, withRect(capture.instances.words, capture.instances.count, index, {...rect, left: rect.left + SHIFT_PX, right: rect.right + SHIFT_PX}));
        expect(report.alike).toBe(false);
        expect(report.exactMismatches).toBeGreaterThan(0);
        expect(diffRgbAt(report, rect.left, rect.top)).toEqual([...RED_ONLY]);
    });

    test("a dropped fill fails", () => {
        const report = compared(capture, withoutInstance(capture.instances.words, capture.instances.count, firstSquareFillWithOutline(instances)));
        expect(report.alike).toBe(false);
    });

    test("a border drawn before its fill fails", () => {
        const index = firstSquareFillWithOutline(instances);
        const report = compared(capture, withSwappedInstances(capture.instances.words, capture.instances.count, index, index + 1));
        expect(report.alike).toBe(false);
    });

    test("a clipped fill drawn without its clip fails", () => {
        const report = compared(capture, withClip(capture.instances.words, capture.instances.count, firstClipped(instances), {left: 0, top: 0, right: SIZE.widthPx, bottom: SIZE.heightPx}));
        expect(report.alike).toBe(false);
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

    test("any difference outside the soft mask fails", () => {
        const expected = new Uint8Array(pixels * RGBA_BYTES_PER_PIXEL), actual = new Uint8Array(expected.length);
        actual[BLUE_BYTE] = SMALLEST_DIFFERENCE;
        const report = compareLookAlike(expected, actual, TINY_SIDE_PX, TINY_SIDE_PX, new Uint8Array(pixels));
        expect([report.exactMismatches, report.alike]).toEqual([ONE_PIXEL, false]);
    });
});

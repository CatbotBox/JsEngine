import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createSystems, World} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {UiButton} from "../../engine/ui/controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../../engine/ui/controls/uiButtonSystem";
import {UiButtonTheme} from "../../engine/ui/controls/uiButtonTheme";
import {UiColorField} from "../../engine/ui/fields/uiColorField";
import {UI_COLOR_FIELD_SYSTEMS} from "../../engine/ui/fields/uiColorFieldSystem";
import {DEFAULT_COLOR_MARKER_LIGHT, DEFAULT_COLOR_SWATCH_COLUMNS} from "../../engine/ui/fields/uiColorFieldTheme";
import type {UiColorPicker} from "../../engine/ui/fields/uiColorPicker";
import {colorPickerOf, openColorPicker} from "../../engine/ui/fields/uiColorPickerPopup";
import {UiContentBox} from "../../engine/ui/node/uiContentBox";
import {measuredContentOf} from "../../engine/ui/node/uiEntityContent";
import {UI_INPUT_SYSTEMS} from "../../engine/ui/input/uiInputSystems";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UI_POPUP_SYSTEMS} from "../../engine/ui/popup/uiPopupDismissSystem";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const SIZE = {widthPx: 400, heightPx: 400};
const SETTLE_STEPS = 3;
const UNIT_WIDTH_PX = 8;
const UNIT_HEIGHT_PX = 16;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const FIELD_X = 1;
const FIELD_Y = 1;
const RED = 0xFF0000;
const WHITE = 0xFFFFFF;
const BLACK = 0x000000;

interface Rendered {
    readonly frame: PixelFrame;
    readonly picker: UiColorPicker;
    readonly world: World;
}

interface PixelBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function renderOpenPicker(): Rendered {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
    createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS]);
    world.resources.insert(new UiButtonTheme());
    world.entityManager.createEntity("camera", [new Camera()]);
    const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
    const field = world.entityManager.createEntity("tint", [Object.assign(new UiColorField(), {value: RED}), button, Object.assign(new UiOffset(), {x: FIELD_X, y: FIELD_Y})]);
    world.step();
    openColorPicker(world, field);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, picker: colorPickerOf(world, field)!, world};
}

function pixelBoxOf(rendered: Rendered, part: "square" | "strip"): PixelBox {
    const content = measuredContentOf(rendered.world.entityManager, rendered.picker[part], new UiContentBox());
    return {
        left: content.left * UNIT_WIDTH_PX,
        top: content.top * UNIT_HEIGHT_PX,
        right: (content.left + content.width) * UNIT_WIDTH_PX,
        bottom: (content.top + content.height) * UNIT_HEIGHT_PX,
    };
}

describe("UiPixelPassSystem colour field and picker", () => {
    test("the field's swatch fills its columns with the exact colour", () => {
        const {frame} = renderOpenPicker();
        const swatchPx = DEFAULT_COLOR_SWATCH_COLUMNS * UNIT_WIDTH_PX;
        const left = FIELD_X * UNIT_WIDTH_PX, top = FIELD_Y * UNIT_HEIGHT_PX;
        expect([rgbAt(frame, left, top), rgbAt(frame, left + swatchPx - 1, top + UNIT_HEIGHT_PX - 1), rgbAt(frame, left + swatchPx, top)]).toEqual([RED, RED, BLACK]);
    });

    test("the square shades per framebuffer pixel, white at the top left, red at the top right and black along the bottom", () => {
        const rendered = renderOpenPicker();
        const {frame} = rendered;
        const box = pixelBoxOf(rendered, "square");
        expect([rgbAt(frame, box.left, box.top), rgbAt(frame, box.right - 1, box.bottom - 1), rgbAt(frame, box.left, box.bottom - 1)]).toEqual([WHITE, BLACK, BLACK]);
        const middleRow = Math.floor((box.top + box.bottom) / 2);
        const shades = new Set<number>();
        for (let x = box.left; x < box.right; x++) shades.add(rgbAt(frame, x, middleRow));
        expect(shades.size).toBeGreaterThan((box.right - box.left) / UNIT_WIDTH_PX * 2);
        const markerPixels = [];
        for (let y = box.top; y < box.top + UNIT_HEIGHT_PX; y++) {
            for (let x = box.right - UNIT_WIDTH_PX; x < box.right; x++) {
                if (rgbAt(frame, x, y) === DEFAULT_COLOR_MARKER_LIGHT) markerPixels.push(x);
            }
        }
        expect(markerPixels.length).toBeGreaterThan(0);
        expect(rgbAt(frame, box.right - 1, box.top)).toBe(RED);
    });

    test("the hue strip shades per framebuffer row from red back to red", () => {
        const rendered = renderOpenPicker();
        const {frame} = rendered;
        const box = pixelBoxOf(rendered, "strip");
        const hues = new Set<number>();
        for (let y = box.top; y < box.bottom; y++) hues.add(rgbAt(frame, box.left, y));
        expect(hues.size).toBeGreaterThan((box.bottom - box.top) / UNIT_HEIGHT_PX * 2);
        expect(rgbAt(frame, box.left, box.bottom - 1)).toBe(RED);
    });
});

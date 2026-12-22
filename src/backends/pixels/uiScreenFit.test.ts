import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createSystems} from "../../engine/core/createSystems";
import {World} from "../../engine/core/world";
import type {Entity} from "../../engine/core";
import {Input} from "../../engine/input/input";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import {Camera} from "../../engine/rendering/camera";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UI_INPUT_SYSTEMS} from "../../engine/ui/input/uiInputSystems";
import {UiInteractable} from "../../engine/ui/input/uiInteractable";
import {UiBox} from "../../engine/ui/node/uiBox";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiScreenFit} from "../../engine/ui/node/uiScreenFit";
import {UI_SCREEN_FIT_SYSTEMS} from "../../engine/ui/node/uiScreenFitSystem";
import {UiSize} from "../../engine/ui/node/uiSize";
import {UiState} from "../../engine/ui/node/uiState";
import {UiTreeIndex} from "../../engine/ui/node/uiTreeIndex";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const DOUBLE_REFERENCE_SIZE = {widthPx: 1280, heightPx: 768};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const FITTED_SCALE = 2;
const BUTTON_COLUMNS = 4, BUTTON_ROWS = 1;
const SETTLE_STEPS = 3;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const BACKGROUND_RGB = 0x000000;
const BUTTON_RGB = resolveTextColorRgb(TextColor.BLUE, BACKGROUND_RGB);

interface ScreenPoint {
    readonly x: number;
    readonly y: number;
    readonly insideFittedButton: boolean;
}

const INSIDE = true;
const OUTSIDE = false;

const PROBES: readonly ScreenPoint[] = [
    {x: 0.5, y: 0.5, insideFittedButton: INSIDE},
    {x: 3.5, y: 0.5, insideFittedButton: INSIDE},
    {x: 6, y: 1.5, insideFittedButton: INSIDE},
    {x: 7.9, y: 1.9, insideFittedButton: INSIDE},
    {x: 8.1, y: 0.5, insideFittedButton: OUTSIDE},
    {x: 1, y: 2.1, insideFittedButton: OUTSIDE},
    {x: 20, y: 10, insideFittedButton: OUTSIDE},
];

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function drawnAt(frame: PixelFrame, point: ScreenPoint): boolean {
    return rgbAt(frame, Math.floor(point.x * UNIT_WIDTH_PX), Math.floor(point.y * UNIT_HEIGHT_PX)) === BUTTON_RGB;
}

function buttonComponents(): [UiOffset, UiSize, UiBox, UiInteractable] {
    const size = Object.assign(new UiSize(), {widthMode: "fixed", width: BUTTON_COLUMNS, heightMode: "fixed", height: BUTTON_ROWS});
    return [new UiOffset(), size, Object.assign(new UiBox(), {background: TextColor.BLUE}), new UiInteractable()];
}

describe("UiScreenFit on the pixels backend", () => {
    test("the UI is drawn at the fitted scale and the pointer hits exactly where it is drawn", () => {
        const presenter = new MemoryPixelPresenter(DOUBLE_REFERENCE_SIZE);
        const world = new World({platform: new MemoryPlatform()});
        installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCREEN_FIT_SYSTEMS]);
        const fit = world.resources.insert(new UiScreenFit());
        const em = world.entityManager;
        const camera = em.createEntity("camera", [new Camera()]);
        const button: Entity = em.createEntity("button", buttonComponents());
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const screen = em.getComponent<ScreenSize>(camera, ScreenSize)!;
        expect([screen.x, screen.y]).toEqual([DOUBLE_REFERENCE_SIZE.widthPx / UNIT_WIDTH_PX, DOUBLE_REFERENCE_SIZE.heightPx / UNIT_HEIGHT_PX]);
        expect([fit.fittedScale, world.resources.get(UiTreeIndex).rootScales[0]]).toEqual([FITTED_SCALE, FITTED_SCALE]);
        const frame = presenter.lastFrame!;
        const drawn = PROBES.map(point => drawnAt(frame, point));
        const hovered = PROBES.map(point => {
            world.resources.getOrCreate(Input).enqueue({type: "pointerMove", x: point.x, y: point.y, ...NO_MODIFIERS});
            world.step();
            return em.getComponent<UiState>(button, UiState)!.hovered;
        });
        const expected = PROBES.map(point => point.insideFittedButton);
        expect(drawn).toEqual(expected);
        expect(hovered).toEqual(expected);
    });
});

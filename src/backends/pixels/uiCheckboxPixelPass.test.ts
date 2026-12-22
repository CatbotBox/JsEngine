import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createSystems, World} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {UiButton} from "../../engine/ui/controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../../engine/ui/controls/uiButtonSystem";
import {UiButtonTheme} from "../../engine/ui/controls/uiButtonTheme";
import {UiToggle} from "../../engine/ui/controls/uiToggle";
import type {UiToggleLookChoice} from "../../engine/ui/controls/uiToggle";
import {UiToggleDrawer} from "../../engine/ui/controls/uiToggleDrawer";
import {UI_TOGGLE_SYSTEMS} from "../../engine/ui/controls/uiToggleSystem";
import {installUiCheckboxes, UiCheckboxDrawer, UiCheckboxTheme} from "../../engine/ui/checkbox";
import {UI_INPUT_SYSTEMS} from "../../engine/ui/input/uiInputSystems";
import {UiContentDrawers} from "../../engine/ui/node/uiContentDrawers";
import {UiDrawList, UI_DRAW_PAINTER, UI_DRAW_TEXT} from "../../engine/ui/node/uiDrawList";
import {UiCheckboxSystem} from "../../engine/ui/checkbox/uiCheckboxSystem";
import {UiText} from "../../engine/ui/node/uiText";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";
import {PIXELS_UI_TOGGLE_PASSES} from "./pixelsUiTogglePasses";

const SIZE = {widthPx: 160, heightPx: 64};
const UNIT_HEIGHT_PX = 16;
const INDICATOR_WIDTH_PX = 24;
const SWITCH_WIDTH_PX = 32;
const SWITCH_KNOB_SHIFT_PX = 6;
const SETTLE_STEPS = 3;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const ON_RGB = 0x4fa3f7, OFF_RGB = 0x8a96a8, MARK_RGB = 0x05070b, EMPTY_RGB = 0x101820;
const CENTRE_X = INDICATOR_WIDTH_PX / 2, CENTRE_Y = UNIT_HEIGHT_PX / 2;
const DASH_ROWS = [7, 8];
const MIN_CHECK_ROWS = 4;
const DARK_CHANNEL_SUM = 0x80;
const CHANNEL_MASK = 0xff;
const RING_INSET_PX = 2;
const LABEL = "Log";

interface Rendered {
    readonly frame: PixelFrame;
    readonly world: World;
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function render(look: UiToggleLookChoice, on: boolean, mixed: boolean): Rendered {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
    createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS]);
    world.resources.insert(new UiButtonTheme());
    world.resources.insert(Object.assign(new UiCheckboxTheme(), {markColor: TextColor.packedRgb(MARK_RGB), emptyColor: TextColor.packedRgb(EMPTY_RGB)}));
    installUiCheckboxes(world);
    world.entityManager.createEntity("camera", [new Camera()]);
    const toggle = Object.assign(new UiToggle(), {on, mixed, look, onColor: TextColor.packedRgb(ON_RGB), offColor: TextColor.packedRgb(OFF_RGB)});
    world.entityManager.createEntity("toggle", [toggle, Object.assign(new UiButton(), {border: "none", paddingX: 0}), Object.assign(new UiText(), {text: LABEL})]);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, world};
}

function markRows(frame: PixelFrame): number[] {
    const rows = new Set<number>();
    for (let y = 0; y < UNIT_HEIGHT_PX; y++) for (let x = 0; x < INDICATOR_WIDTH_PX; x++) {
        const rgb = rgbAt(frame, x, y);
        const sum = (rgb >> RED_SHIFT & CHANNEL_MASK) + (rgb >> GREEN_SHIFT & CHANNEL_MASK) + (rgb & CHANNEL_MASK);
        if (rgb !== 0 && sum < DARK_CHANNEL_SUM) rows.add(y);
    }
    return [...rows];
}

function kindsDrawn(world: World): number[] {
    const list = world.resources.get(UiDrawList);
    return Array.from(list.kinds.subarray(0, list.count));
}

describe("checkboxes on the pixels backend", () => {
    test("replace the toggle's glyph drawer with the checkbox drawer", () => {
        const drawers = render("checkbox", false, false).world.resources.get(UiContentDrawers).drawers;
        expect(drawers.some(drawer => drawer instanceof UiToggleDrawer)).toBe(false);
        expect(drawers.filter(drawer => drawer instanceof UiCheckboxDrawer).length).toBe(1);
    });

    test("a checked box is filled in the on colour with the mark drawn across it, and no indicator glyphs", () => {
        const {frame, world} = render("checkbox", true, false);
        expect(kindsDrawn(world).includes(UI_DRAW_PAINTER)).toBe(true);
        expect(markRows(frame).length).toBeGreaterThan(MIN_CHECK_ROWS - 1);
        expect(rgbAt(frame, CENTRE_X + RING_INSET_PX, CENTRE_Y - RING_INSET_PX * 2)).toBe(ON_RGB);
    });

    test("an unchecked box is a ring in the off colour around the empty colour", () => {
        const {frame} = render("checkbox", false, false);
        const ringLeft = Array.from({length: CENTRE_X}, (_, x) => rgbAt(frame, x, CENTRE_Y)).indexOf(OFF_RGB);
        expect(ringLeft).toBeGreaterThan(0);
        expect(rgbAt(frame, CENTRE_X, CENTRE_Y)).toBe(EMPTY_RGB);
    });

    test("a mixed box shows a dash, not the check", () => {
        const {frame} = render("checkbox", false, true);
        expect(markRows(frame)).toEqual(DASH_ROWS);
        expect(rgbAt(frame, CENTRE_X, CENTRE_Y + RING_INSET_PX * 2)).toBe(ON_RGB);
    });

    test("the switch look is painted too: a filled track in the on colour with the knob on the right, no indicator glyphs", () => {
        const {frame, world} = render("switch", true, false);
        expect(kindsDrawn(world).filter(kind => kind === UI_DRAW_TEXT).length).toBe(1);
        expect(rgbAt(frame, SWITCH_WIDTH_PX / 2 - SWITCH_KNOB_SHIFT_PX, CENTRE_Y)).toBe(ON_RGB);
        expect(rgbAt(frame, SWITCH_WIDTH_PX / 2 + SWITCH_KNOB_SHIFT_PX, CENTRE_Y)).toBe(MARK_RGB);
    });

    test("a switched off switch is a ring in the off colour around the empty colour, its knob on the left in the off colour", () => {
        const {frame} = render("switch", false, false);
        expect(rgbAt(frame, SWITCH_WIDTH_PX / 2 - SWITCH_KNOB_SHIFT_PX, CENTRE_Y)).toBe(OFF_RGB);
        expect(rgbAt(frame, SWITCH_WIDTH_PX / 2 + SWITCH_KNOB_SHIFT_PX, CENTRE_Y)).toBe(EMPTY_RGB);
    });

    test("the pixels toggle pass list installs the checkbox system, so pixel games with toggles paint them without installing it", () => {
        expect([...PIXELS_UI_TOGGLE_PASSES]).toEqual([UiCheckboxSystem]);
        expect(UiCheckboxSystem.renderPass).toBe("uiToggles");
    });
});

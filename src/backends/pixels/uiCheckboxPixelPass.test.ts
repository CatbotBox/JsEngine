import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";
import {TextColor} from "../../engine/rendering/textColor";
import {UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UI_TOGGLE_SYSTEMS, UiButton, UiButtonTheme, UiToggle} from "../../engine/ui";
import {UiCheckboxTheme} from "../../engine/ui/checkbox";
import {UI_DRAW_TEXT, UiDrawList} from "../../engine/ui/node/uiDrawList";
import {drawnTextsOf, labelled} from "../../engine/testing/uiTestRig";
import type {PixelFrame} from "./pixelFrame";
import {PIXELS_UI_TOGGLE_PASSES} from "./pixelsUiTogglePasses";
import {rgbAt, rgbsIn} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const UNIT_HEIGHT_PX = 16;
const DARK_CHANNEL_SUM = 0x80;
const BOX_WIDTH_PX = 24;
const CENTRE_X = 12, CENTRE_Y = 8;
const ON = Color.hex("#4fa3f7"), OFF = Color.hex("#8a96a8"), MARK = Color.hex("#05070b"), EMPTY = Color.hex("#101820");

function render(fields: Partial<UiToggle>): PixelFrame {
    const scene = new PixelScene({systems: [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS], passes: [...PIXELS_UI_PASSES, ...PIXELS_UI_TOGGLE_PASSES]});
    const {resources} = scene.world;
    resources.insert(new UiButtonTheme());
    resources.insert(Object.assign(new UiCheckboxTheme(), {markColor: TextColor.packedRgb(MARK), emptyColor: TextColor.packedRgb(EMPTY)}));
    const toggle = Object.assign(new UiToggle(), {onColor: TextColor.packedRgb(ON), offColor: TextColor.packedRgb(OFF)}, fields);
    scene.entityManager.createEntity("toggle", [toggle, Object.assign(new UiButton(), {border: "none", paddingX: 0}), labelled("Log")]);
    const frame = scene.settle();
    expect(drawnTextsOf(resources.get(UiDrawList), UI_DRAW_TEXT).map(({text}) => text)).toEqual(["Log"]);
    return frame;
}

function isMostlyMark(rgb: Color): boolean {
    return rgb !== 0 && (rgb >> RED_SHIFT) + (rgb >> GREEN_SHIFT & CHANNEL_MASK) + (rgb & CHANNEL_MASK) < DARK_CHANNEL_SUM;
}

function markRows(frame: PixelFrame): number[] {
    return Array.from({length: UNIT_HEIGHT_PX}, (_, y) => y).filter(y => [...rgbsIn(frame, 0, y, BOX_WIDTH_PX, y + 1)].some(isMostlyMark));
}

describe("checkboxes on the pixels backend", () => {
    test("the toggle passes paint a checked box filled in the on colour with a mark across it, and a mixed one with a dash", () => {
        const checked = render({look: "checkbox", on: true}), mixed = render({look: "checkbox", mixed: true});
        expect([markRows(checked).length > 3, rgbAt(checked, CENTRE_X + 2, CENTRE_Y - 4)]).toEqual([true, ON]);
        expect([markRows(mixed), rgbAt(mixed, CENTRE_X, CENTRE_Y + 4)]).toEqual([[7, 8], ON]);
    });

    test("an unchecked box is a ring in the off colour around the empty colour", () => {
        const frame = render({look: "checkbox"});
        expect([rgbsIn(frame, 0, CENTRE_Y, CENTRE_X, CENTRE_Y + 1).has(OFF), rgbAt(frame, 0, CENTRE_Y), rgbAt(frame, CENTRE_X, CENTRE_Y)]).toEqual([true, 0, EMPTY]);
    });

    test("a switch is a track in the on colour with its knob on the right, or a ring around the empty colour with its knob on the left in the off colour", () => {
        const knobAndTrack = (frame: PixelFrame) => [10, 22].map(x => rgbAt(frame, x, CENTRE_Y));
        expect([knobAndTrack(render({look: "switch", on: true})), knobAndTrack(render({look: "switch"}))]).toEqual([[ON, MARK], [OFF, EMPTY]]);
    });
});

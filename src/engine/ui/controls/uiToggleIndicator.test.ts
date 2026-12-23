import {describe, expect, test} from "../../testing/harness";
import {TextColor} from "../../rendering/textColor";
import {ASCII_PIXEL_FONT} from "../../rendering/text/asciiPixelFont";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import {UiToggle} from "./uiToggle";
import {toggleIndicatorColor, toggleIndicatorText, UI_TOGGLE_INDICATORS} from "./uiToggleIndicator";
import {UI_TOGGLE_LOOKS, UiToggleTheme} from "./uiToggleTheme";
import type {UiToggleLook} from "./uiToggleTheme";

const LOOKS = Object.values(UI_TOGGLE_LOOKS);
const ON = true;
const OFF = false;
const MIXED = true;
const SINGLE_VALUE = false;

function toggle(fields: Partial<UiToggle>): UiToggle {
    return Object.assign(new UiToggle(), fields);
}

function style(fields: Partial<UiToggleTheme>): UiToggleTheme {
    return Object.assign(new UiToggleTheme(), fields);
}

describe("toggle indicators", () => {
    test("a checkbox shows [x] or [ ], a switch moves its knob right when on, and mixed shows [-] or a switch without its knob", () => {
        const shown = (look: UiToggleLook) => [toggleIndicatorText(look, ON, SINGLE_VALUE), toggleIndicatorText(look, OFF, SINGLE_VALUE), toggleIndicatorText(look, ON, MIXED), toggleIndicatorText(look, OFF, MIXED)];
        expect([shown("checkbox"), shown("switch")]).toEqual([["[x]", "[ ]", "[-]", "[-]"], ["( \u2588)", "(\u2588 )", "(\u2500\u2500)", "(\u2500\u2500)"]]);
    });

    test("each look is as wide on and mixed as off, and every indicator glyph is one the pixel font draws", () => {
        for (const look of LOOKS) {
            const offColumns = lineWidthUnits(UI_TOGGLE_INDICATORS[look].off, COLUMN_METRICS);
            expect([lineWidthUnits(UI_TOGGLE_INDICATORS[look].on, COLUMN_METRICS), lineWidthUnits(UI_TOGGLE_INDICATORS[look].mixed, COLUMN_METRICS)]).toEqual([offColumns, offColumns]);
        }
        const glyphs = LOOKS.flatMap(look => [...UI_TOGGLE_INDICATORS[look].on, ...UI_TOGGLE_INDICATORS[look].off, ...UI_TOGGLE_INDICATORS[look].mixed]);
        expect(glyphs.filter(glyph => !ASCII_PIXEL_FONT.hasGlyph(glyph.codePointAt(0)!))).toEqual([]);
    });

    test("a toggle's own indicator colours win over the theme's, and a default theme colour follows the label", () => {
        const theme = style({onColor: TextColor.GREEN, offColor: TextColor.DEFAULT});
        const label = TextColor.BRIGHT_CYAN;
        expect([toggleIndicatorColor(toggle({on: ON}), theme, label), toggleIndicatorColor(toggle({on: OFF}), theme, label)]).toEqual([TextColor.GREEN, label]);
        const own = toggle({onColor: TextColor.YELLOW, offColor: TextColor.RED});
        expect([toggleIndicatorColor(Object.assign(own, {on: ON}), theme, label), toggleIndicatorColor(toggle({on: OFF, offColor: TextColor.RED}), theme, label)])
            .toEqual([TextColor.YELLOW, TextColor.RED]);
    });
});

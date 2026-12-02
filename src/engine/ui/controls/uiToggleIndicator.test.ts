import {describe, expect, test} from "../../testing/harness";
import {TextColor} from "../../rendering/textColor";
import {ASCII_PIXEL_FONT} from "../../rendering/text/asciiPixelFont";
import {lineColumns} from "../text/textColumns";
import {UiToggle} from "./uiToggle";
import {resolvedToggleLook, TOGGLE_LABEL_GAP_COLUMNS, toggleIndicatorColor, toggleIndicatorText, toggleLeadingColumns, UI_TOGGLE_INDICATORS} from "./uiToggleIndicator";
import {UI_TOGGLE_LOOKS, UiToggleTheme} from "./uiToggleTheme";

const LOOKS = Object.values(UI_TOGGLE_LOOKS);
const LABEL = "Sound";
const ON = true;
const OFF = false;

function toggle(fields: Partial<UiToggle>): UiToggle {
    return Object.assign(new UiToggle(), fields);
}

function style(fields: Partial<UiToggleTheme>): UiToggleTheme {
    return Object.assign(new UiToggleTheme(), fields);
}

describe("toggle indicators", () => {
    test("a checkbox shows [x] or [ ] and a switch moves its knob right when on", () => {
        expect([toggleIndicatorText("checkbox", ON), toggleIndicatorText("checkbox", OFF)]).toEqual(["[x]", "[ ]"]);
        expect([toggleIndicatorText("switch", ON), toggleIndicatorText("switch", OFF)]).toEqual(["( \u2588)", "(\u2588 )"]);
    });

    test("each look is as wide on as off, and every indicator glyph is one the pixel font draws", () => {
        for (const look of LOOKS) expect(lineColumns(UI_TOGGLE_INDICATORS[look].on)).toBe(lineColumns(UI_TOGGLE_INDICATORS[look].off));
        const glyphs = LOOKS.flatMap(look => [...UI_TOGGLE_INDICATORS[look].on, ...UI_TOGGLE_INDICATORS[look].off]);
        expect(glyphs.filter(glyph => !ASCII_PIXEL_FONT.hasGlyph(glyph.codePointAt(0)!))).toEqual([]);
    });

    test("the leading columns hold the indicator and, before a label, one gap column", () => {
        for (const look of LOOKS) {
            const indicator = lineColumns(UI_TOGGLE_INDICATORS[look].off);
            expect([toggleLeadingColumns(look, LABEL), toggleLeadingColumns(look, "")]).toEqual([indicator + TOGGLE_LABEL_GAP_COLUMNS, indicator]);
        }
    });

    test("a toggle's own look wins over the theme's, and an inherited look takes the theme's", () => {
        const theme = style({look: "switch"});
        expect([resolvedToggleLook(toggle({}), theme), resolvedToggleLook(toggle({look: "checkbox"}), theme)]).toEqual(["switch", "checkbox"]);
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

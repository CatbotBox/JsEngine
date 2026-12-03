import {describe, expect, test} from "../../testing/harness";
import {TextColor} from "../../rendering/textColor";
import {ASCII_PIXEL_FONT} from "../../rendering/text/asciiPixelFont";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import {UiToggle} from "./uiToggle";
import {resolvedToggleLook, TOGGLE_LABEL_GAP_COLUMNS, toggleIndicatorColor, toggleIndicatorText, toggleLeadingColumns, UI_TOGGLE_INDICATORS} from "./uiToggleIndicator";
import {UI_TOGGLE_LOOKS, UiToggleTheme} from "./uiToggleTheme";

const LOOKS = Object.values(UI_TOGGLE_LOOKS);
const LABEL = "Sound";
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
    test("a checkbox shows [x] or [ ] and a switch moves its knob right when on", () => {
        expect([toggleIndicatorText("checkbox", ON, SINGLE_VALUE), toggleIndicatorText("checkbox", OFF, SINGLE_VALUE)]).toEqual(["[x]", "[ ]"]);
        expect([toggleIndicatorText("switch", ON, SINGLE_VALUE), toggleIndicatorText("switch", OFF, SINGLE_VALUE)]).toEqual(["( \u2588)", "(\u2588 )"]);
    });

    test("a mixed toggle shows [-], or a switch without its knob, whether it is on or off", () => {
        expect([toggleIndicatorText("checkbox", ON, MIXED), toggleIndicatorText("checkbox", OFF, MIXED)]).toEqual(["[-]", "[-]"]);
        expect(toggleIndicatorText("switch", OFF, MIXED)).toBe("(\u2500\u2500)");
    });

    test("each look is as wide on and mixed as off, and every indicator glyph is one the pixel font draws", () => {
        for (const look of LOOKS) {
            const offColumns = lineWidthUnits(UI_TOGGLE_INDICATORS[look].off, COLUMN_METRICS);
            expect([lineWidthUnits(UI_TOGGLE_INDICATORS[look].on, COLUMN_METRICS), lineWidthUnits(UI_TOGGLE_INDICATORS[look].mixed, COLUMN_METRICS)]).toEqual([offColumns, offColumns]);
        }
        const glyphs = LOOKS.flatMap(look => [...UI_TOGGLE_INDICATORS[look].on, ...UI_TOGGLE_INDICATORS[look].off, ...UI_TOGGLE_INDICATORS[look].mixed]);
        expect(glyphs.filter(glyph => !ASCII_PIXEL_FONT.hasGlyph(glyph.codePointAt(0)!))).toEqual([]);
    });

    test("the leading columns hold the indicator and, before a label, one gap column", () => {
        for (const look of LOOKS) {
            const indicator = lineWidthUnits(UI_TOGGLE_INDICATORS[look].off, COLUMN_METRICS);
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

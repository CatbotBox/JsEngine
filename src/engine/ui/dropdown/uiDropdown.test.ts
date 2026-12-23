import {describe, expect, test} from "../../testing/harness";
import {TextColor} from "../../rendering/textColor";
import {UiDropdown} from "./uiDropdown";
import {dropdownIndicatorColor, dropdownTrailingUnits, selectedDropdownLabel, widestDropdownLabelUnits} from "./uiDropdownIndicator";
import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";
import {UiDropdownTheme} from "./uiDropdownTheme";
import {MIXED_VALUE_TEXT} from "../node/uiState";
import {COLUMN_METRICS} from "../text/textMetrics";

const OPTIONS = ["low", "high"];
const HIGH = 1;
const OUT_OF_RANGE = 2;

describe("UiDropdown", () => {
    test("the shown label is the selected option, or nothing when the selection is unset or out of range", () => {
        const shown = (selected: number) => selectedDropdownLabel({options: OPTIONS, selected, mixed: false});
        expect([shown(HIGH), shown(NO_DROPDOWN_SELECTION), shown(OUT_OF_RANGE)]).toEqual(["high", "", ""]);
        expect(selectedDropdownLabel({options: OPTIONS, selected: HIGH, mixed: true})).toBe(MIXED_VALUE_TEXT);
    });

    test("the columns after a label pad it to the widest option and add a gap, and without any label there is no gap", () => {
        const style = Object.assign(new UiDropdownTheme(), {indicator: "v"});
        const trailing = (label: string, options: readonly string[]) => dropdownTrailingUnits(style, label, widestDropdownLabelUnits(options, COLUMN_METRICS), COLUMN_METRICS);
        expect([trailing("high", OPTIONS), trailing("low", OPTIONS), trailing("", OPTIONS), trailing("", [])]).toEqual([2, 3, 6, 1]);
    });

    test("the indicator takes its colour from the dropdown, then the theme, then the label", () => {
        const themed = Object.assign(new UiDropdownTheme(), {indicatorColor: TextColor.CYAN});
        const own = Object.assign(new UiDropdown(), {indicatorColor: TextColor.RED});
        expect([dropdownIndicatorColor(own, themed, TextColor.WHITE), dropdownIndicatorColor(new UiDropdown(), themed, TextColor.WHITE), dropdownIndicatorColor(new UiDropdown(), new UiDropdownTheme(), TextColor.WHITE)])
            .toEqual([TextColor.RED, TextColor.CYAN, TextColor.WHITE]);
    });
});

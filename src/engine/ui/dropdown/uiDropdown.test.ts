import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {NULL_ENTITY, World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {UiBox} from "../node/uiBox";
import {UiButton} from "../controls/uiButton";
import {UiDropdown} from "./uiDropdown";
import {
    dropdownIndicatorColor,
    DROPDOWN_INDICATOR_GAP_COLUMNS,
    dropdownTrailingUnits,
    fitsWidestDropdownOption,
    selectedDropdownLabel,
    widestDropdownLabelUnits,
} from "./uiDropdownIndicator";
import {NO_DROPDOWN_SELECTION} from "./uiDropdownSelection";
import {UiDropdownState} from "./uiDropdownState";
import {DEFAULT_DROPDOWN_INDICATOR, UiDropdownTheme} from "./uiDropdownTheme";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {MIXED_VALUE_TEXT, UiState} from "../node/uiState";
import {UiText} from "../node/uiText";
import {COLUMN_METRICS} from "../text/textMetrics";

const OPTIONS = ["low", "high"];
const HIGH = 1;
const OUT_OF_RANGE = 2;
const INDICATOR_COLUMNS = 1;
const NO_RESERVED_COLUMNS = 0;

describe("UiDropdown", () => {
    test("a dropdown brings a button with its box, label, layout, click and focus, and the state its open list lives in", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entityManager = world.entityManager;
        const dropdown = entityManager.createEntity("quality", [Object.assign(new UiDropdown(), {options: OPTIONS})]);
        const brought = [UiButton, UiDropdownState, UiRect, UiState, UiBox, UiText, UiLayout, UiInteractable, UiFocusable];
        expect(brought.filter(ctor => !entityManager.hasComponent(dropdown, ctor)).map(ctor => ctor.name)).toEqual([]);
        expect(entityManager.getComponent<UiDropdownState>(dropdown, UiDropdownState)?.popup).toBe(NULL_ENTITY);
    });

    test("a new dropdown has no options, selects nothing and takes its indicator colour from the theme", () => {
        const dropdown = new UiDropdown();
        expect([dropdown.options, dropdown.selected, TextColor.isDefault(dropdown.indicatorColor)]).toEqual([[], NO_DROPDOWN_SELECTION, true]);
    });

    test("the shown label is the selected option, or nothing when the selection is unset or out of range", () => {
        const shown = (selected: number) => selectedDropdownLabel({options: OPTIONS, selected, mixed: false});
        expect([shown(HIGH), shown(NO_DROPDOWN_SELECTION), shown(OUT_OF_RANGE)]).toEqual(["high", "", ""]);
        expect(selectedDropdownLabel({options: OPTIONS, selected: HIGH, mixed: true})).toBe(MIXED_VALUE_TEXT);
    });

    test("the indicator takes a gap after a label, no gap without one, and its colour from the dropdown, then the theme, then the label", () => {
        const style = new UiDropdownTheme();
        expect([style.indicator, dropdownTrailingUnits(style, "high", NO_RESERVED_COLUMNS, COLUMN_METRICS), dropdownTrailingUnits(style, "", NO_RESERVED_COLUMNS, COLUMN_METRICS)])
            .toEqual([DEFAULT_DROPDOWN_INDICATOR, INDICATOR_COLUMNS + DROPDOWN_INDICATOR_GAP_COLUMNS, INDICATOR_COLUMNS]);
        const themed = Object.assign(new UiDropdownTheme(), {indicatorColor: TextColor.CYAN});
        const own = Object.assign(new UiDropdown(), {indicatorColor: TextColor.RED});
        expect([dropdownIndicatorColor(own, themed, TextColor.WHITE), dropdownIndicatorColor(new UiDropdown(), themed, TextColor.WHITE), dropdownIndicatorColor(new UiDropdown(), style, TextColor.WHITE)])
            .toEqual([TextColor.RED, TextColor.CYAN, TextColor.WHITE]);
    });

    test("the trailing columns pad a shorter label out to the widest option, so label, gap and indicator always span the same width", () => {
        const style = new UiDropdownTheme();
        const widest = widestDropdownLabelUnits(OPTIONS, COLUMN_METRICS);
        const spanOf = (label: string) => label.length + dropdownTrailingUnits(style, label, widest, COLUMN_METRICS);
        expect([widest, spanOf("low"), spanOf("high"), spanOf("")]).toEqual([4, 6, 6, 6]);
        expect(widestDropdownLabelUnits([], COLUMN_METRICS)).toBe(NO_RESERVED_COLUMNS);
    });

    test("a dropdown fits its widest option unless the app sized its width", () => {
        const fixed = Object.assign(new UiSize(), {widthMode: "fixed"}), fill = Object.assign(new UiSize(), {widthMode: "fill"});
        expect([fitsWidestDropdownOption(undefined), fitsWidestDropdownOption(new UiSize()), fitsWidestDropdownOption(fixed), fitsWidestDropdownOption(fill)])
            .toEqual([true, true, false, false]);
    });
});

import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import type {Resource} from "../core";
import {TextColor} from "../rendering/textColor";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../scene/dataAssetDocument";
import {dataAssetsOf} from "../scene/dataAssets";
import {registerSchemaEntries} from "../scene/schemaEntries";
import {
    UI_BUTTON_THEME_SCHEMA_ENTRY,
    UI_DROPDOWN_THEME_SCHEMA_ENTRY,
    UI_LIST_THEME_SCHEMA_ENTRY,
    UI_MODAL_THEME_SCHEMA_ENTRY,
    UI_SLIDER_THEME_SCHEMA_ENTRY,
    UI_TOGGLE_THEME_SCHEMA_ENTRY,
    UI_TOOLTIP_THEME_SCHEMA_ENTRY,
} from "./schemas";
import {builtInUiButtonTheme, UI_BUTTON_THEME_RESOURCE_NAME, UiButtonTheme} from "./controls/uiButtonTheme";
import {builtInUiDropdownTheme, DEFAULT_DROPDOWN_INDICATOR, DEFAULT_DROPDOWN_VISIBLE_ROWS, UI_DROPDOWN_THEME_RESOURCE_NAME, UiDropdownTheme} from "./dropdown/uiDropdownTheme";
import {builtInUiListTheme, UI_LIST_THEME_RESOURCE_NAME, UiListTheme} from "./list/uiListTheme";
import {builtInUiModalTheme, UI_MODAL_THEME_RESOURCE_NAME, UiModalTheme} from "./popup/uiModalTheme";
import {builtInUiSliderTheme, DEFAULT_SLIDER_TRACK_COLUMNS, UI_SLIDER_THEME_RESOURCE_NAME, UiSliderTheme} from "./controls/uiSliderTheme";
import {builtInUiToggleTheme, UI_TOGGLE_THEME_RESOURCE_NAME, UiToggleTheme} from "./controls/uiToggleTheme";
import {builtInUiTooltipTheme, DEFAULT_TOOLTIP_DELAY_SECONDS, DEFAULT_TOOLTIP_MAX_WIDTH_UNITS, UI_TOOLTIP_THEME_RESOURCE_NAME, UiTooltipTheme} from "./popup/uiTooltipTheme";

const THEMED_PALETTE = 14;
const THEMED_RADIUS = 1;
const THEMED_TRACK_COLUMNS = 9;
const THEMED_VISIBLE_ROWS = 5;
const THEMED_GAP = 2;
const THEMED_DELAY_SECONDS = 1.5;

function loadedTheme<T extends Resource>(type: string, fields: Record<string, unknown>, theme: new () => T): T {
    const path = `assets/${type}.asset.json`;
    const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, fields});
    const world = new World({platform: new MemoryPlatform({files: {[path]: text}})});
    const registry = new ComponentSchemaRegistry();
    registerSchemaEntries(registry, [
        UI_BUTTON_THEME_SCHEMA_ENTRY,
        UI_TOGGLE_THEME_SCHEMA_ENTRY,
        UI_SLIDER_THEME_SCHEMA_ENTRY,
        UI_DROPDOWN_THEME_SCHEMA_ENTRY,
        UI_MODAL_THEME_SCHEMA_ENTRY,
        UI_TOOLTIP_THEME_SCHEMA_ENTRY,
        UI_LIST_THEME_SCHEMA_ENTRY,
    ]);
    return dataAssetsOf(world, registry).load(path, theme);
}

describe("button, toggle, slider, dropdown, modal, tooltip and list themes", () => {
    test("the built-in button theme shows hover, press and keyboard focus on a single border with room beside the label", () => {
        const button = builtInUiButtonTheme();
        expect(button.border).toBe("single");
        expect([button.hoveredBackground, button.pressedBackground, button.focusedBackground].some(color => TextColor.isDefault(color))).toBe(false);
        expect(new Set([button.hoveredBackground, button.pressedBackground, button.focusedBackground]).size).toBe(3);
        expect(button.paddingX).toBeGreaterThan(0);
    });

    test("a data asset sets the button theme fields it names and leaves the rest at the built-in theme", () => {
        const fields = {foreground: {palette: THEMED_PALETTE}, border: "none", cornerRadius: THEMED_RADIUS};
        const loaded = loadedTheme(UI_BUTTON_THEME_RESOURCE_NAME, fields, UiButtonTheme);
        expect([loaded.foreground, loaded.border, loaded.cornerRadius]).toEqual([TextColor.palette(THEMED_PALETTE), "none", THEMED_RADIUS]);
        expect([loaded.hoveredBackground, loaded.paddingX]).toEqual([builtInUiButtonTheme().hoveredBackground, builtInUiButtonTheme().paddingX]);
    });

    test("the built-in toggle theme is a checkbox with a coloured on indicator, and a data asset sets only the toggle fields it names", () => {
        const toggle = builtInUiToggleTheme();
        expect([toggle.look, TextColor.isDefault(toggle.onColor), toggle.onColor === toggle.offColor]).toEqual(["checkbox", false, false]);
        const loaded = loadedTheme(UI_TOGGLE_THEME_RESOURCE_NAME, {look: "switch"}, UiToggleTheme);
        expect([loaded.look, loaded.onColor, loaded.offColor]).toEqual(["switch", toggle.onColor, toggle.offColor]);
    });

    test("the built-in slider theme sets a track width with distinct track and thumb colours, and a data asset sets only the slider fields it names", () => {
        const slider = builtInUiSliderTheme();
        expect([slider.trackColumns, TextColor.isDefault(slider.trackColor), TextColor.isDefault(slider.thumbColor), slider.trackColor === slider.thumbColor])
            .toEqual([DEFAULT_SLIDER_TRACK_COLUMNS, false, false, false]);
        const loaded = loadedTheme(UI_SLIDER_THEME_RESOURCE_NAME, {trackColumns: THEMED_TRACK_COLUMNS, fillColor: {palette: THEMED_PALETTE}}, UiSliderTheme);
        expect([loaded.trackColumns, loaded.fillColor, loaded.trackColor, loaded.thumbColor])
            .toEqual([THEMED_TRACK_COLUMNS, TextColor.palette(THEMED_PALETTE), slider.trackColor, slider.thumbColor]);
    });

    test("the built-in dropdown theme draws a filled popup with a distinct highlight, and a data asset sets only the dropdown fields it names", () => {
        const dropdown = builtInUiDropdownTheme();
        expect([dropdown.indicator, dropdown.maxVisibleRows, TextColor.isDefault(dropdown.popupBackground), dropdown.highlightBackground === dropdown.popupBackground])
            .toEqual([DEFAULT_DROPDOWN_INDICATOR, DEFAULT_DROPDOWN_VISIBLE_ROWS, false, false]);
        const fields = {indicator: "v", maxVisibleRows: THEMED_VISIBLE_ROWS, highlightBackground: {palette: THEMED_PALETTE}};
        const loaded = loadedTheme(UI_DROPDOWN_THEME_RESOURCE_NAME, fields, UiDropdownTheme);
        expect([loaded.indicator, loaded.maxVisibleRows, loaded.highlightBackground, loaded.popupBorder])
            .toEqual(["v", THEMED_VISIBLE_ROWS, TextColor.palette(THEMED_PALETTE), dropdown.popupBorder]);
    });

    test("the built-in modal theme leaves the backdrop see-through around a filled, bordered dialog, and a data asset sets only the modal fields it names", () => {
        const modal = builtInUiModalTheme();
        expect([TextColor.isDefault(modal.backdrop), TextColor.isDefault(modal.background), modal.border, modal.paddingX > 0, modal.gap > 0]).toEqual([true, false, "single", true, true]);
        const loaded = loadedTheme(UI_MODAL_THEME_RESOURCE_NAME, {backdrop: {palette: THEMED_PALETTE}, gap: THEMED_GAP}, UiModalTheme);
        expect([loaded.backdrop, loaded.gap, loaded.background, loaded.border]).toEqual([TextColor.palette(THEMED_PALETTE), THEMED_GAP, modal.background, modal.border]);
    });

    test("the built-in tooltip theme shows dark text on a filled box after a short delay, wrapping at a width, and a data asset sets only the tooltip fields it names", () => {
        const tooltip = builtInUiTooltipTheme();
        expect([tooltip.delaySeconds, tooltip.maxWidth, TextColor.isDefault(tooltip.background), tooltip.background === tooltip.foreground])
            .toEqual([DEFAULT_TOOLTIP_DELAY_SECONDS, DEFAULT_TOOLTIP_MAX_WIDTH_UNITS, false, false]);
        const loaded = loadedTheme(UI_TOOLTIP_THEME_RESOURCE_NAME, {delaySeconds: THEMED_DELAY_SECONDS, border: "single"}, UiTooltipTheme);
        expect([loaded.delaySeconds, loaded.border, loaded.maxWidth, loaded.background]).toEqual([THEMED_DELAY_SECONDS, "single", tooltip.maxWidth, tooltip.background]);
    });

    test("the built-in list theme tells hover, unfocused and focused selection and the cursor apart, and a data asset sets only the list fields it names", () => {
        const list = builtInUiListTheme();
        const shades = [list.hoveredRowBackground, list.selectedRowBackground, list.focusedSelectedRowBackground];
        expect([shades.some(color => TextColor.isDefault(color)), list.selectedRowBackground === list.focusedSelectedRowBackground, TextColor.isDefault(list.cursorRowForeground)])
            .toEqual([false, false, false]);
        const loaded = loadedTheme(UI_LIST_THEME_RESOURCE_NAME, {focusedSelectedRowBackground: {palette: THEMED_PALETTE}}, UiListTheme);
        expect([loaded.focusedSelectedRowBackground, loaded.selectedRowBackground]).toEqual([TextColor.palette(THEMED_PALETTE), list.selectedRowBackground]);
    });
});

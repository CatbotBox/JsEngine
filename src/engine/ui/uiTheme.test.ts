import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import {TextColor} from "../rendering/textColor";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../scene/dataAssetDocument";
import {dataAssetsOf} from "../scene/dataAssets";
import {registerSchemaEntries} from "../scene/schemaEntries";
import {UI_THEME_SCHEMA_ENTRY} from "./schemas";
import {UiButtonStyle} from "./uiButtonStyle";
import {DEFAULT_DROPDOWN_INDICATOR, DEFAULT_DROPDOWN_VISIBLE_ROWS, UiDropdownStyle} from "./uiDropdownStyle";
import {UiListStyle} from "./uiListStyle";
import {UiModalStyle} from "./uiModalStyle";
import {DEFAULT_SLIDER_TRACK_COLUMNS, UiSliderStyle} from "./uiSliderStyle";
import {builtInUiTheme, UI_THEME_RESOURCE_NAME, UiTheme} from "./uiTheme";
import {UiToggleStyle} from "./uiToggleStyle";
import {DEFAULT_TOOLTIP_DELAY_SECONDS, DEFAULT_TOOLTIP_MAX_WIDTH_UNITS, UiTooltipStyle} from "./uiTooltipStyle";

const THEME_PATH = "assets/uiTheme.asset.json";
const THEMED_PALETTE = 14;
const THEMED_RADIUS = 1;
const THEMED_TRACK_COLUMNS = 9;
const THEMED_VISIBLE_ROWS = 5;
const THEMED_GAP = 2;
const THEMED_DELAY_SECONDS = 1.5;

describe("UiTheme", () => {
    test("the built-in button style shows hover, press and keyboard focus on a single border with room beside the label", () => {
        const button = builtInUiTheme().button;
        expect(button.border).toBe("single");
        expect([button.hoveredBackground, button.pressedBackground, button.focusedBackground].some(color => TextColor.isDefault(color))).toBe(false);
        expect(new Set([button.hoveredBackground, button.pressedBackground, button.focusedBackground]).size).toBe(3);
        expect(button.paddingX).toBeGreaterThan(0);
        expect(new UiTheme().button).toEqual(new UiButtonStyle());
    });

    test("a data asset sets the button fields it names and leaves the rest at the built-in style", () => {
        const fields = {button: {foreground: {palette: THEMED_PALETTE}, border: "none", cornerRadius: THEMED_RADIUS}};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiTheme);
        expect([loaded.button.foreground, loaded.button.border, loaded.button.cornerRadius]).toEqual([TextColor.palette(THEMED_PALETTE), "none", THEMED_RADIUS]);
        expect([loaded.button.hoveredBackground, loaded.button.paddingX]).toEqual([builtInUiTheme().button.hoveredBackground, builtInUiTheme().button.paddingX]);
        expect(loaded.button).toBeInstanceOf(UiButtonStyle);
    });

    test("the built-in toggle style is a checkbox with a coloured on indicator, and a data asset sets only the toggle fields it names", () => {
        const toggle = builtInUiTheme().toggle;
        expect([toggle.look, TextColor.isDefault(toggle.onColor), toggle.onColor === toggle.offColor]).toEqual(["checkbox", false, false]);
        const fields = {toggle: {look: "switch"}};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiTheme);
        expect([loaded.toggle.look, loaded.toggle.onColor, loaded.toggle.offColor]).toEqual(["switch", toggle.onColor, toggle.offColor]);
        expect(loaded.toggle).toBeInstanceOf(UiToggleStyle);
        expect(loaded.button).toEqual(new UiButtonStyle());
    });

    test("the built-in slider style sets a track width with distinct track and thumb colours, and a data asset sets only the slider fields it names", () => {
        const slider = builtInUiTheme().slider;
        expect([slider.trackColumns, TextColor.isDefault(slider.trackColor), TextColor.isDefault(slider.thumbColor), slider.trackColor === slider.thumbColor])
            .toEqual([DEFAULT_SLIDER_TRACK_COLUMNS, false, false, false]);
        const fields = {slider: {trackColumns: THEMED_TRACK_COLUMNS, fillColor: {palette: THEMED_PALETTE}}};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiTheme);
        expect([loaded.slider.trackColumns, loaded.slider.fillColor, loaded.slider.trackColor, loaded.slider.thumbColor])
            .toEqual([THEMED_TRACK_COLUMNS, TextColor.palette(THEMED_PALETTE), slider.trackColor, slider.thumbColor]);
        expect(loaded.slider).toBeInstanceOf(UiSliderStyle);
        expect(loaded.toggle).toEqual(new UiToggleStyle());
    });

    test("the built-in dropdown style draws a filled popup with a distinct highlight, and a data asset sets only the dropdown fields it names", () => {
        const dropdown = builtInUiTheme().dropdown;
        expect([dropdown.indicator, dropdown.maxVisibleRows, TextColor.isDefault(dropdown.popupBackground), dropdown.highlightBackground === dropdown.popupBackground])
            .toEqual([DEFAULT_DROPDOWN_INDICATOR, DEFAULT_DROPDOWN_VISIBLE_ROWS, false, false]);
        const fields = {dropdown: {indicator: "v", maxVisibleRows: THEMED_VISIBLE_ROWS, highlightBackground: {palette: THEMED_PALETTE}}};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiTheme);
        expect([loaded.dropdown.indicator, loaded.dropdown.maxVisibleRows, loaded.dropdown.highlightBackground, loaded.dropdown.popupBorder])
            .toEqual(["v", THEMED_VISIBLE_ROWS, TextColor.palette(THEMED_PALETTE), dropdown.popupBorder]);
        expect(loaded.dropdown).toBeInstanceOf(UiDropdownStyle);
        expect(loaded.slider).toEqual(new UiSliderStyle());
    });

    test("the built-in modal style leaves the backdrop see-through around a filled, bordered dialog, and a data asset sets only the modal fields it names", () => {
        const modal = builtInUiTheme().modal;
        expect([TextColor.isDefault(modal.backdrop), TextColor.isDefault(modal.background), modal.border, modal.paddingX > 0, modal.gap > 0]).toEqual([true, false, "single", true, true]);
        const fields = {modal: {backdrop: {palette: THEMED_PALETTE}, gap: THEMED_GAP}};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiTheme);
        expect([loaded.modal.backdrop, loaded.modal.gap, loaded.modal.background, loaded.modal.border]).toEqual([TextColor.palette(THEMED_PALETTE), THEMED_GAP, modal.background, modal.border]);
        expect(loaded.modal).toBeInstanceOf(UiModalStyle);
        expect(loaded.dropdown).toEqual(new UiDropdownStyle());
    });

    test("the built-in tooltip style shows dark text on a filled box after a short delay, wrapping at a width, and a data asset sets only the tooltip fields it names", () => {
        const tooltip = builtInUiTheme().tooltip;
        expect([tooltip.delaySeconds, tooltip.maxWidth, TextColor.isDefault(tooltip.background), tooltip.background === tooltip.foreground])
            .toEqual([DEFAULT_TOOLTIP_DELAY_SECONDS, DEFAULT_TOOLTIP_MAX_WIDTH_UNITS, false, false]);
        const fields = {tooltip: {delaySeconds: THEMED_DELAY_SECONDS, border: "single"}};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiTheme);
        expect([loaded.tooltip.delaySeconds, loaded.tooltip.border, loaded.tooltip.maxWidth, loaded.tooltip.background]).toEqual([THEMED_DELAY_SECONDS, "single", tooltip.maxWidth, tooltip.background]);
        expect(loaded.tooltip).toBeInstanceOf(UiTooltipStyle);
        expect(loaded.modal).toEqual(new UiModalStyle());
    });

    test("the built-in list style tells hover, unfocused and focused selection and the cursor apart, and a data asset sets only the list fields it names", () => {
        const list = builtInUiTheme().list;
        const shades = [list.hoveredRowBackground, list.selectedRowBackground, list.focusedSelectedRowBackground];
        expect([shades.some(color => TextColor.isDefault(color)), list.selectedRowBackground === list.focusedSelectedRowBackground, TextColor.isDefault(list.cursorRowForeground)])
            .toEqual([false, false, false]);
        const fields = {list: {focusedSelectedRowBackground: {palette: THEMED_PALETTE}}};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiTheme);
        expect([loaded.list.focusedSelectedRowBackground, loaded.list.selectedRowBackground]).toEqual([TextColor.palette(THEMED_PALETTE), list.selectedRowBackground]);
        expect(loaded.list).toBeInstanceOf(UiListStyle);
        expect(loaded.tooltip).toEqual(new UiTooltipStyle());
    });
});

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
import {builtInUiTheme, UI_THEME_RESOURCE_NAME, UiTheme} from "./uiTheme";
import {UiToggleStyle} from "./uiToggleStyle";

const THEME_PATH = "assets/uiTheme.asset.json";
const THEMED_PALETTE = 14;
const THEMED_RADIUS = 1;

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
});

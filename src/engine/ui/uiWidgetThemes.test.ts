import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import type {Resource} from "../core";
import {TextColor} from "../rendering/textColor";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../scene/dataAssetDocument";
import {dataAssetsOf} from "../scene/dataAssets";
import {registerSchemaEntries} from "../scene/schemaEntries";
import {UiButtonTheme} from "./controls/uiButtonTheme";
import {UiSliderTheme} from "./controls/uiSliderTheme";
import {UiToggleTheme} from "./controls/uiToggleTheme";
import {UiDockTheme} from "./dock/uiDockTheme";
import {UiSplitTheme} from "./dock/uiSplitTheme";
import {UiTabsTheme} from "./dock/uiTabsTheme";
import {UiDropdownTheme} from "./dropdown/uiDropdownTheme";
import {UiVectorFieldTheme, vectorLabelColor} from "./fields/uiVectorFieldTheme";
import {UiListTheme} from "./list/uiListTheme";
import {UiModalTheme} from "./popup/uiModalTheme";
import {UiTooltipTheme} from "./popup/uiTooltipTheme";
import * as uiSchemas from "./schemas";

const THEMED_PALETTE = 14;

interface ThemeAsset {
    readonly theme: new () => Resource;
    readonly color: string;
    readonly plain: Readonly<Record<string, string | number>>;
}

const THEME_ASSETS: readonly ThemeAsset[] = [
    {theme: UiButtonTheme, color: "foreground", plain: {border: "none", cornerRadius: 1}},
    {theme: UiToggleTheme, color: "onColor", plain: {look: "switch"}},
    {theme: UiSliderTheme, color: "fillColor", plain: {trackColumns: 9}},
    {theme: UiDropdownTheme, color: "highlightBackground", plain: {indicator: "v", maxVisibleRows: 5}},
    {theme: UiModalTheme, color: "backdrop", plain: {gap: 2}},
    {theme: UiTooltipTheme, color: "background", plain: {delaySeconds: 1.5, border: "single"}},
    {theme: UiListTheme, color: "focusedSelectedRowBackground", plain: {}},
    {theme: UiSplitTheme, color: "color", plain: {rowGlyph: "|"}},
    {theme: UiTabsTheme, color: "closeColor", plain: {closeGlyph: "x", paddingX: 2}},
    {theme: UiDockTheme, color: "previewColor", plain: {previewBorder: "single", rootEdgeBand: 4}},
    {theme: UiVectorFieldTheme, color: "xLabelColor", plain: {axisGap: 2}},
];

describe("widget themes", () => {
    test("a data asset sets the theme fields it names and leaves the rest at the built-in theme", () => {
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, Object.values(uiSchemas));
        for (const {theme, color, plain} of THEME_ASSETS) {
            const type = registry.resourceByCtor(theme)!.name, path = `assets/${type}.asset.json`;
            const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, fields: {...plain, [color]: {palette: THEMED_PALETTE}}});
            const world = new World({platform: new MemoryPlatform({files: {[path]: text}})});
            expect([type, dataAssetsOf(world, registry).load(path, theme)]).toEqual([type, Object.assign(new theme(), plain, {[color]: TextColor.palette(THEMED_PALETTE)})]);
        }
    });

    test("the terminal look gives states and parts that must be told apart colours of their own", () => {
        const button = new UiButtonTheme(), list = new UiListTheme(), slider = new UiSliderTheme(), toggle = new UiToggleTheme(), vector = new UiVectorFieldTheme();
        for (const colors of [
            [TextColor.DEFAULT, button.hoveredBackground, button.pressedBackground, button.focusedBackground],
            [TextColor.DEFAULT, list.selectedRowBackground, list.focusedSelectedRowBackground],
            [TextColor.DEFAULT, slider.trackColor, slider.thumbColor],
            [toggle.onColor, toggle.offColor],
            [0, 1, 2, 3].map(axis => vectorLabelColor(vector, axis)),
        ]) expect(new Set(colors).size).toBe(colors.length);
    });
});

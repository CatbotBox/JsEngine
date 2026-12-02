import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import type {Resource} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {ComponentSchemaRegistry} from "../../scene/componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../scene/dataAssetDocument";
import {dataAssetsOf} from "../../scene/dataAssets";
import {registerSchemaEntries} from "../../scene/schemaEntries";
import {UI_DOCK_THEME_SCHEMA_ENTRY, UI_SPLIT_THEME_SCHEMA_ENTRY, UI_TABS_THEME_SCHEMA_ENTRY} from "../schemas";
import {builtInUiDockTheme, UI_DOCK_THEME_RESOURCE_NAME, UiDockTheme} from "./uiDockTheme";
import {builtInUiSplitTheme, UI_SPLIT_THEME_RESOURCE_NAME, UiSplitTheme} from "./uiSplitTheme";
import {builtInUiTabsTheme, UI_TABS_THEME_RESOURCE_NAME, UiTabsTheme} from "./uiTabsTheme";

const THEMED_PALETTE = 13;

function loadedTheme<T extends Resource>(type: string, fields: Record<string, unknown>, theme: new () => T): T {
    const path = `assets/${type}.asset.json`;
    const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, fields});
    const world = new World({platform: new MemoryPlatform({files: {[path]: text}})});
    const registry = new ComponentSchemaRegistry();
    registerSchemaEntries(registry, [UI_SPLIT_THEME_SCHEMA_ENTRY, UI_TABS_THEME_SCHEMA_ENTRY, UI_DOCK_THEME_SCHEMA_ENTRY]);
    return dataAssetsOf(world, registry).load(path, theme);
}

describe("split, tabs and dock themes", () => {
    test("a data asset sets only the split theme fields it names", () => {
        const loaded = loadedTheme(UI_SPLIT_THEME_RESOURCE_NAME, {rowGlyph: "|", color: {palette: THEMED_PALETTE}}, UiSplitTheme);
        expect([loaded.rowGlyph, loaded.color, loaded.columnGlyph, loaded.thickness]).toEqual(["|", TextColor.palette(THEMED_PALETTE), builtInUiSplitTheme().columnGlyph, builtInUiSplitTheme().thickness]);
    });

    test("a data asset sets only the tabs theme fields it names", () => {
        const loaded = loadedTheme(UI_TABS_THEME_RESOURCE_NAME, {closeGlyph: "x", paddingX: 2}, UiTabsTheme);
        expect([loaded.closeGlyph, loaded.paddingX, loaded.separatorGlyph]).toEqual(["x", 2, builtInUiTabsTheme().separatorGlyph]);
    });

    test("a data asset sets only the dock theme fields it names", () => {
        const loaded = loadedTheme(UI_DOCK_THEME_RESOURCE_NAME, {previewBorder: "single", rootEdgeBand: 4}, UiDockTheme);
        expect([loaded.previewBorder, loaded.rootEdgeBand, loaded.minimumWidth]).toEqual(["single", 4, builtInUiDockTheme().minimumWidth]);
    });
});

import {BarGlyphCanvas, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker, SCREEN_UNIT_HEIGHT_PER_WIDTH, TextColor} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {HostGlyphSource, PixelFontGlyphSource} from "@jsengine/engine/rendering/text";
import {COLUMN_METRICS, UI_GLYPH_SOURCES, UiBox, UiButton, UiButtonTheme, UiDisplaySettings, UiListTheme, UiMenuTheme, UiScaleSnapping, UiTabsTheme, UiText, UiTextField, uiTextMetricsOf, UiVectorFieldTheme} from "@jsengine/engine/ui";
import {UiFontTextMetrics, UiFontTextSettings} from "@jsengine/engine/ui/font";
import {UiToastTheme} from "@jsengine/engine/ui/notice";
import {UI_SCALE_STORAGE_KEY} from "../../model/uiScaleChoices";
import {zoomSettingsText} from "../../project/windowZoom";
import {editorAppStorageOf} from "./editorAppStorage";
import {EDITOR_CSS_FONT, EDITOR_CSS_ROW_PX, WINDOW_BASE_UI_SCALE, WINDOW_UI_FONT} from "./editorCssFont";
import {appliedUiScale, applyStoredUiScale, setUiScalePreference} from "./uiScalePreference";
import {CELLS_APP_LOOK} from "./cellsAppLook";
import {consoleLevelColor} from "./consoleRowLook";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_DISABLED_TEXT} from "./editorCssColors";
import {EditorAppLookRole} from "./lookComponents";
import {lookRoleNamed} from "./lookRoles";
import {windowUiThemes} from "./windowFieldThemes";

const TEXT_OVER_RAISED_PANEL_AT_DISABLED_OPACITY = 0x6b727e;
const NO_BACKEND = undefined;
const STORED_UI_SCALE = 1.5;
const RAISED_BUTTON_PALETTE_INDEX = 238;
const CUSTOM_PLACEHOLDER_PALETTE_INDEX = 13;
const CUSTOM_PLACEHOLDER = TextColor.palette(CUSTOM_PLACEHOLDER_PALETTE_INDEX);
const CHOSEN_UI_SCALE = 1.25;
const WINDOW_ROW_HEIGHT_PX = 18;
const WINDOW_UNIT_WIDTH_PX = 9;
const PIXELS_BACKEND_UNIT_WIDTH_PX = 8;
const WITH_HOST_CANVAS = true;
const DPR_ONE_AND_A_HALF = 1.5;
const SNAPPED_UNIT_PX_AT_ONE_AND_A_HALF = 14;
const WITHOUT_HOST_CANVAS = false;

function lookWorld(backend: RenderBackendKind | undefined, hostCanvas: boolean = WITHOUT_HOST_CANVAS): World {
    const world = new World({platform: new MemoryPlatform()});
    if (backend !== undefined) insertRenderBackendMarker(world, backend);
    if (hostCanvas) world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
    createSystems(world, [EditorAppLookSystem]);
    return world;
}

function withRole(world: World, role: string, ...components: readonly (UiBox | UiButton | UiText)[]): Entity {
    return world.entityManager.createEntity(role, [Object.assign(new EditorAppLookRole(), {role}), ...components]);
}

describe("the editor app's look (window colours on pixels and gpu, terminal colours on cells)", () => {
    test("pixels and gpu pick the window look and install every widget theme; cells and a world without a backend keep the engine's built-in themes", () => {
        for (const backend of ["pixels", "gpu"] as const) {
            const world = lookWorld(backend);
            world.step();
            expect([editorAppLookOf(world).kind, world.resources.get(UiButtonTheme).background]).toEqual(["window", css.panelRaised]);
        }
        const terminalBackends: readonly (RenderBackendKind | undefined)[] = ["cells", NO_BACKEND];
        for (const backend of terminalBackends) {
            const world = lookWorld(backend);
            world.step();
            expect([editorAppLookOf(world), world.resources.tryGet(UiButtonTheme), world.resources.tryGet(UiDisplaySettings)?.glyphSource]).toEqual([CELLS_APP_LOOK, undefined, undefined]);
        }
    });

    test("the window themes cover each widget theme once and take their colours from the window's palette", () => {
        const themes = windowUiThemes();
        expect(new Set(themes.map(theme => theme.constructor)).size).toBe(themes.length);
        const world = lookWorld("pixels");
        world.step();
        const resources = world.resources;
        expect([
            resources.get(UiListTheme).focusedSelectedRowBackground,
            resources.get(UiTabsTheme).stripBackground,
            resources.get(UiMenuTheme).highlightBackground,
            resources.get(UiVectorFieldTheme).xLabelColor,
            resources.get(UiToastTheme).borderColor,
            consoleLevelColor(editorAppLookOf(world), "error"),
        ]).toEqual([css.selectionStrong, css.panel, css.selectionStrong, css.axisX, css.border, css.danger]);
        expect(TextColor.rgbOf(EDITOR_CSS_DISABLED_TEXT)).toBe(TEXT_OVER_RAISED_PANEL_AT_DISABLED_OPACITY);
    });

    test("on pixels the app draws its UI text with the host's glyphs and keeps the UI scale; on cells it stays on the pixel font", () => {
        const window = lookWorld("pixels");
        window.resources.getOrCreate(UiDisplaySettings).scale = STORED_UI_SCALE;
        window.step();
        const settings = window.resources.get(UiDisplaySettings);
        expect([settings.glyphSource, settings.scale]).toEqual([UI_GLYPH_SOURCES.host, STORED_UI_SCALE]);
        const cells = lookWorld("cells");
        cells.resources.getOrCreate(UiDisplaySettings);
        cells.step();
        expect(cells.resources.get(UiDisplaySettings).glyphSource).toBe(UI_GLYPH_SOURCES.pixelFont);
    });

    test("the window font's rows set the base UI scale to 9 px units on the default pixels unit", () => {
        expect([EDITOR_CSS_ROW_PX, WINDOW_UI_FONT.sizeRows * EDITOR_CSS_ROW_PX, WINDOW_BASE_UI_SCALE * PIXELS_BACKEND_UNIT_WIDTH_PX]).toEqual([WINDOW_ROW_HEIGHT_PX, EDITOR_CSS_FONT.sizePx, WINDOW_UNIT_WIDTH_PX]);
    });

    test("on pixels and gpu the window look draws proportional text in the window font where the host has a canvas; cells keeps column text", () => {
        for (const backend of ["pixels", "gpu"] as const) {
            const world = lookWorld(backend, WITH_HOST_CANVAS);
            world.step();
            const settings = world.resources.get(UiFontTextSettings);
            expect([uiTextMetricsOf(world) instanceof UiFontTextMetrics, settings.family, settings.sizeRows]).toEqual([true, WINDOW_UI_FONT.family, WINDOW_UI_FONT.sizeRows]);
        }
        const cells = lookWorld("cells", WITH_HOST_CANVAS);
        cells.step();
        expect([uiTextMetricsOf(cells), cells.resources.tryGet(UiFontTextSettings)]).toEqual([COLUMN_METRICS, undefined]);
    });

    test("when the UI unit snaps to whole device pixels the window font is scaled back, so text keeps its size (13.5 px units drawn as 14 at DPR 1.5)", () => {
        const world = lookWorld("pixels", WITH_HOST_CANVAS);
        world.resources.getOrCreate(UiDisplaySettings).scale = WINDOW_BASE_UI_SCALE * DPR_ONE_AND_A_HALF;
        world.resources.getOrCreate(UiScaleSnapping).use({
            effectiveScale: requested => Math.round(requested * PIXELS_BACKEND_UNIT_WIDTH_PX) / PIXELS_BACKEND_UNIT_WIDTH_PX,
            deviceUnitsPerUiUnitX: effective => effective * PIXELS_BACKEND_UNIT_WIDTH_PX,
            deviceUnitsPerUiUnitY: effective => effective * PIXELS_BACKEND_UNIT_WIDTH_PX * SCREEN_UNIT_HEIGHT_PER_WIDTH,
        });
        world.step();
        const fontPxOnSnappedRow = world.resources.get(UiFontTextSettings).sizeRows * SNAPPED_UNIT_PX_AT_ONE_AND_A_HALF * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        expect(fontPxOnSnappedRow).toBeCloseTo(EDITOR_CSS_FONT.sizePx * DPR_ONE_AND_A_HALF);
        world.resources.get(UiDisplaySettings).scale = WINDOW_BASE_UI_SCALE;
        world.step();
        expect(world.resources.get(UiFontTextSettings).sizeRows).toBe(WINDOW_UI_FONT.sizeRows);
    });

    test("the UI scale preference scales from the look's base: 100% is the window font's row on pixels and one cell per unit on cells", () => {
        const window = lookWorld("pixels");
        editorAppStorageOf(window).write(UI_SCALE_STORAGE_KEY, zoomSettingsText(STORED_UI_SCALE));
        applyStoredUiScale(window);
        expect([window.resources.get(UiDisplaySettings).scale, appliedUiScale(window)]).toEqual([STORED_UI_SCALE * WINDOW_BASE_UI_SCALE, STORED_UI_SCALE]);
        setUiScalePreference(window, CHOSEN_UI_SCALE);
        expect([window.resources.get(UiDisplaySettings).scale, appliedUiScale(window), editorAppStorageOf(window).read(UI_SCALE_STORAGE_KEY)])
            .toEqual([CHOSEN_UI_SCALE * WINDOW_BASE_UI_SCALE, CHOSEN_UI_SCALE, zoomSettingsText(CHOSEN_UI_SCALE)]);
        const cells = lookWorld("cells");
        setUiScalePreference(cells, CHOSEN_UI_SCALE);
        expect([cells.resources.get(UiDisplaySettings).scale, appliedUiScale(cells)]).toEqual([CHOSEN_UI_SCALE, CHOSEN_UI_SCALE]);
    });

    test("look roles paint panels, raised buttons and notes from the look, keeping the terminal colours on cells", () => {
        const expected = {
            pixels: [css.panel, css.panelRaised, css.muted],
            cells: [TextColor.DEFAULT, TextColor.palette(RAISED_BUTTON_PALETTE_INDEX), TextColor.BRIGHT_BLACK],
        };
        for (const backend of ["pixels", "cells"] as const) {
            const world = lookWorld(backend);
            const panel = withRole(world, "panel", new UiBox());
            const button = withRole(world, "raisedButton", new UiButton());
            const note = withRole(world, "note", new UiText());
            world.step();
            const entityManager = world.entityManager;
            expect([
                entityManager.getComponent<UiBox>(panel, UiBox)!.background,
                entityManager.getComponent<UiButton>(button, UiButton)!.background,
                entityManager.getComponent<UiText>(note, UiText)!.foreground,
            ]).toEqual(expected[backend]);
        }
        expect(() => lookRoleNamed("sidebar")).toThrow();
    });

    test("on pixels a text field in the engine's colours takes the look's colours, and one with its own colours keeps them", () => {
        const world = lookWorld("pixels");
        const plain = world.entityManager.createEntity("plain", [new UiTextField()]);
        const custom = world.entityManager.createEntity("custom", [Object.assign(new UiTextField(), {placeholderColor: CUSTOM_PLACEHOLDER})]);
        world.step();
        const fieldOf = (entity: Entity) => world.entityManager.getComponent<UiTextField>(entity, UiTextField)!;
        expect([fieldOf(plain).placeholderColor, fieldOf(plain).foreground, fieldOf(custom).placeholderColor]).toEqual([css.muted, css.text, CUSTOM_PLACEHOLDER]);
    });
});

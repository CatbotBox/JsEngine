import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker, TextColor} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UI_GLYPH_SOURCES, UiBox, UiButton, UiButtonTheme, UiDisplaySettings, UiListTheme, UiMenuTheme, UiTabsTheme, UiText, UiTextField, UiVectorFieldTheme} from "@jsengine/engine/ui";
import {UiToastTheme} from "@jsengine/engine/ui/notice";
import {CELLS_APP_LOOK} from "./cellsAppLook";
import {consoleLevelColor} from "./consoleRowLook";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_DISABLED_TEXT} from "./editorCssColors";
import {EditorAppLookRole} from "./lookComponents";
import {lookRoleNamed} from "./lookRoles";
import {windowUiThemes} from "./windowFieldThemes";

const DOM_EDITOR_CSS = join(__dirname, "..", "..", "launch", "editor.css");
const ROOT_BLOCK = /:root\s*\{([^}]*)\}/;
const HEX_CUSTOM_PROPERTY = /--([a-z-]+):\s*#([0-9a-f]{6});/g;
const HEX_RADIX = 16;
const TEXT_OVER_RAISED_PANEL_AT_DISABLED_OPACITY = 0x6b727e;
const NO_BACKEND = undefined;
const STORED_UI_SCALE = 1.5;
const RAISED_BUTTON_PALETTE_INDEX = 238;
const CUSTOM_PLACEHOLDER_PALETTE_INDEX = 13;
const CUSTOM_PLACEHOLDER = TextColor.palette(CUSTOM_PLACEHOLDER_PALETTE_INDEX);

function camelCaseOf(kebab: string): string {
    return kebab.replace(/-([a-z])/g, (_dash, letter: string) => letter.toUpperCase());
}

function domRootColors(): Map<string, number> {
    const root = ROOT_BLOCK.exec(readFileSync(DOM_EDITOR_CSS, "utf8"))?.[1] ?? "";
    return new Map([...root.matchAll(HEX_CUSTOM_PROPERTY)].map(([, name, hex]) => [camelCaseOf(name), parseInt(hex, HEX_RADIX)]));
}

function lookWorld(backend: RenderBackendKind | undefined): World {
    const world = new World({platform: new MemoryPlatform()});
    if (backend !== undefined) insertRenderBackendMarker(world, backend);
    createSystems(world, [EditorAppLookSystem]);
    return world;
}

function withRole(world: World, role: string, ...components: readonly (UiBox | UiButton | UiText)[]): Entity {
    return world.entityManager.createEntity(role, [Object.assign(new EditorAppLookRole(), {role}), ...components]);
}

describe("the editor app's look (DOM editor colours on pixels and gpu, terminal colours on cells)", () => {
    test("every colour token is the DOM editor's :root custom property of the same name", () => {
        const dom = domRootColors();
        expect(Object.entries(css).map(([name, color]) => [name, TextColor.rgbOf(color)])).toEqual(Object.keys(css).map(name => [name, dom.get(name)]));
    });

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

    test("the window themes cover each widget theme once and map the tokens the DOM editor uses for the same parts", () => {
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

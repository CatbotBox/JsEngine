import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import type {Entity, Resource} from "../core";
import {insertRenderBackendMarker, RENDER_BACKEND_KINDS} from "../rendering/renderBackend";
import type {RenderBackendKind} from "../rendering/renderBackend";
import {TextColor} from "../rendering/textColor";
import {builtInUiCheckboxTheme, checkboxThemeOf, UiCheckboxTheme} from "./checkbox/uiCheckboxTheme";
import {UiButton} from "./controls/uiButton";
import {UiButtonSystem} from "./controls/uiButtonSystem";
import {builtInUiButtonTheme, buttonThemeOf, UiButtonTheme} from "./controls/uiButtonTheme";
import {builtInUiSliderTheme, sliderThemeOf, UiSliderTheme} from "./controls/uiSliderTheme";
import {builtInUiToggleTheme, toggleThemeOf, UiToggleTheme} from "./controls/uiToggleTheme";
import {builtInUiDockTheme, dockThemeOf, UiDockTheme} from "./dock/uiDockTheme";
import {builtInUiSplitTheme, splitThemeOf, UiSplitTheme} from "./dock/uiSplitTheme";
import {builtInUiTabsTheme, tabsThemeOf, UiTabsTheme} from "./dock/uiTabsTheme";
import {builtInUiDropdownTheme, dropdownThemeOf, UiDropdownTheme} from "./dropdown/uiDropdownTheme";
import {builtInUiColorFieldTheme, colorFieldThemeOf, UiColorFieldTheme} from "./fields/uiColorFieldTheme";
import {builtInUiVectorFieldTheme, UiVectorFieldTheme, vectorFieldThemeOf} from "./fields/uiVectorFieldTheme";
import {builtInUiFoldoutTheme, foldoutThemeOf, UiFoldoutTheme} from "./foldout/uiFoldoutTheme";
import {builtInUiListTheme, listThemeOf, UiListTheme} from "./list/uiListTheme";
import {builtInUiTreeTheme, treeThemeOf, UiTreeTheme} from "./list/uiTreeTheme";
import {builtInUiMenuTheme, menuThemeOf, UiMenuTheme} from "./menu/uiMenuTheme";
import {UiBox} from "./node/uiBox";
import {builtInUiToastTheme, toastThemeOf, UiToastTheme} from "./notice/uiToastTheme";
import {builtInUiPickerTheme, pickerThemeOf, UiPickerTheme} from "./picker/uiPickerTheme";
import {builtInUiModalTheme, modalThemeOf, UiModalTheme} from "./popup/uiModalTheme";
import {builtInUiTooltipTheme, tooltipThemeOf, UiTooltipTheme} from "./popup/uiTooltipTheme";
import {UI_LOOKS, uiLookOf} from "./uiLook";
import type {UiLook} from "./uiLook";
import {uiWindowColors} from "./uiWindowColors";

interface LookTheme {
    readonly name: string;
    readonly themeClass: new () => Resource;
    readonly builtIn: (look: UiLook) => Readonly<object>;
    readonly themeOf: (world: World) => Readonly<object>;
}

const LOOK_THEMES: readonly LookTheme[] = [
    {name: "button", themeClass: UiButtonTheme, builtIn: builtInUiButtonTheme, themeOf: buttonThemeOf},
    {name: "toggle", themeClass: UiToggleTheme, builtIn: builtInUiToggleTheme, themeOf: toggleThemeOf},
    {name: "slider", themeClass: UiSliderTheme, builtIn: builtInUiSliderTheme, themeOf: sliderThemeOf},
    {name: "dropdown", themeClass: UiDropdownTheme, builtIn: builtInUiDropdownTheme, themeOf: dropdownThemeOf},
    {name: "modal", themeClass: UiModalTheme, builtIn: builtInUiModalTheme, themeOf: modalThemeOf},
    {name: "tooltip", themeClass: UiTooltipTheme, builtIn: builtInUiTooltipTheme, themeOf: tooltipThemeOf},
    {name: "list", themeClass: UiListTheme, builtIn: builtInUiListTheme, themeOf: listThemeOf},
    {name: "tree", themeClass: UiTreeTheme, builtIn: builtInUiTreeTheme, themeOf: treeThemeOf},
    {name: "menu", themeClass: UiMenuTheme, builtIn: builtInUiMenuTheme, themeOf: menuThemeOf},
    {name: "vector field", themeClass: UiVectorFieldTheme, builtIn: builtInUiVectorFieldTheme, themeOf: vectorFieldThemeOf},
    {name: "colour field", themeClass: UiColorFieldTheme, builtIn: builtInUiColorFieldTheme, themeOf: colorFieldThemeOf},
    {name: "split", themeClass: UiSplitTheme, builtIn: builtInUiSplitTheme, themeOf: splitThemeOf},
    {name: "tabs", themeClass: UiTabsTheme, builtIn: builtInUiTabsTheme, themeOf: tabsThemeOf},
    {name: "dock", themeClass: UiDockTheme, builtIn: builtInUiDockTheme, themeOf: dockThemeOf},
    {name: "foldout", themeClass: UiFoldoutTheme, builtIn: builtInUiFoldoutTheme, themeOf: foldoutThemeOf},
    {name: "picker", themeClass: UiPickerTheme, builtIn: builtInUiPickerTheme, themeOf: pickerThemeOf},
    {name: "toast", themeClass: UiToastTheme, builtIn: builtInUiToastTheme, themeOf: toastThemeOf},
    {name: "checkbox", themeClass: UiCheckboxTheme, builtIn: builtInUiCheckboxTheme, themeOf: checkboxThemeOf},
];

const EXPECTED_LOOKS: Readonly<Record<RenderBackendKind, UiLook>> = {cells: UI_LOOKS.terminal, pixels: UI_LOOKS.window, gpu: UI_LOOKS.window};
const BOX_DRAWN_BORDER_KEYS = ["border", "popupBorder"] as const;
const ROUNDED_WINDOW_THEMES = [builtInUiButtonTheme, builtInUiMenuTheme, builtInUiModalTheme] as const;
const NO_CORNER_RADIUS = 0;

function newWorld(backendOrNone: RenderBackendKind | undefined): World {
    const world = new World({platform: new MemoryPlatform()});
    if (backendOrNone !== undefined) insertRenderBackendMarker(world, backendOrNone);
    return world;
}

function boxOf(world: World, entity: Entity): UiBox {
    return world.entityManager.getComponent<UiBox>(entity, UiBox)!;
}

describe("UI looks", () => {
    test("a world without a render backend draws the terminal look", () => {
        const world = newWorld(undefined);
        expect(uiLookOf(world)).toBe(UI_LOOKS.terminal);
        for (const theme of LOOK_THEMES) expect([theme.name, theme.themeOf(world)]).toEqual([theme.name, theme.builtIn(UI_LOOKS.terminal)]);
    });

    test("cells draw the terminal look, pixels and gpu the window look, for every widget theme", () => {
        for (const kind of RENDER_BACKEND_KINDS) {
            const world = newWorld(kind), look = EXPECTED_LOOKS[kind];
            expect([kind, uiLookOf(world)]).toEqual([kind, look]);
            for (const theme of LOOK_THEMES) expect(theme.themeOf(world) === theme.builtIn(look)).toBe(true);
        }
    });

    test("the terminal look is exactly each theme class's defaults, and each look is built once", () => {
        for (const theme of LOOK_THEMES) {
            expect([theme.name, theme.builtIn(UI_LOOKS.terminal)]).toEqual([theme.name, new theme.themeClass()]);
            expect(theme.builtIn(UI_LOOKS.window) === theme.builtIn(UI_LOOKS.window)).toBe(true);
            expect([theme.name, theme.builtIn(UI_LOOKS.window)]).not.toEqual([theme.name, theme.builtIn(UI_LOOKS.terminal)]);
        }
    });

    test("the window look draws no box-drawing borders on widgets, rounds buttons, menus and dialogs, and paints with the window palette", () => {
        for (const theme of LOOK_THEMES) {
            const window = theme.builtIn(UI_LOOKS.window) as Readonly<Record<string, unknown>>;
            for (const key of BOX_DRAWN_BORDER_KEYS.filter(candidate => candidate in window)) expect([theme.name, key, window[key]]).toEqual([theme.name, key, "none"]);
        }
        for (const builtIn of ROUNDED_WINDOW_THEMES) expect(builtIn(UI_LOOKS.window).cornerRadius).toBeGreaterThan(NO_CORNER_RADIUS);
        const colors = uiWindowColors();
        expect([builtInUiButtonTheme(UI_LOOKS.window).background, builtInUiButtonTheme(UI_LOOKS.window).foreground, builtInUiToggleTheme(UI_LOOKS.window).onColor]).toEqual([colors.raised, colors.text, colors.accent]);
    });

    test("a theme resource the game inserts wins over the built-in look on every backend", () => {
        for (const kind of RENDER_BACKEND_KINDS) {
            const world = newWorld(kind);
            for (const theme of LOOK_THEMES) {
                const inserted = world.resources.insert(new theme.themeClass());
                expect(theme.themeOf(world) === inserted).toBe(true);
            }
        }
    });

    test("buttons styled before the backend was installed restyle to the window look once the pixels backend arrives", () => {
        const world = newWorld(undefined);
        world.getOrCreateSystem(UiButtonSystem);
        const ok = world.entityManager.createEntity("ok", [new UiButton()]);
        world.step();
        expect([boxOf(world, ok).border, boxOf(world, ok).background]).toEqual(["single", TextColor.DEFAULT]);
        insertRenderBackendMarker(world, "pixels");
        world.step();
        const window = builtInUiButtonTheme(UI_LOOKS.window);
        expect([boxOf(world, ok).border, boxOf(world, ok).background, boxOf(world, ok).cornerRadius]).toEqual(["none", window.background, window.cornerRadius]);
    });
});

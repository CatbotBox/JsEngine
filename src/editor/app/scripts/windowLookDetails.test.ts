import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, System, World} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker, RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiBox, UiButton, UiButtonTheme, UiDropdown, UiLayout, UiModal, UiTabsTheme, UiTextField, UiToggleTheme} from "@jsengine/engine/ui";
import {UiBoxPaint, UiBoxPaintRules, UiBoxPaintSystem} from "@jsengine/engine/ui/boxPaint";
import {UiCheckboxSystem} from "@jsengine/engine/ui/checkbox";
import {UiFontTextSettings} from "@jsengine/engine/ui/font";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_RULE_COLORS} from "./editorCssColors";
import {EDITOR_CSS_REM, WINDOW_SHAPES} from "./editorCssShapes";
import {EditorAppLookOnly, EditorAppLookRole} from "./lookComponents";
import {windowColorFieldTheme} from "./windowFieldThemes";
import {EditorAppLookDetailsSystem} from "./lookDetailsSystem";

const DOM_EDITOR_CSS = join(__dirname, "..", "..", "launch", "editor.css");
const DOM_EDITOR_PAGE = join(__dirname, "..", "..", "page");
const SETTLE_STEPS = 3;
const REM_PATTERN = /([\d.]+)rem/g;
const FIRST = 0;
const SECOND = 1;
const ROUNDED_ELSEWHERE = 0.5;
const HEX_RADIX = 16;

class RenderedOutlineProbeSystem extends System {
    public static watched: Entity | undefined;
    public static readonly outlinedWhenRendered: boolean[] = [];

    override systemGroup() {
        return RenderingSystemGroup;
    }

    onUpdate(): void {
        const watched = RenderedOutlineProbeSystem.watched;
        if (watched !== undefined) RenderedOutlineProbeSystem.outlinedWhenRendered.push(this.entityManager.hasComponent(watched, UiBoxPaint));
    }
}

function lookWorld(backend: RenderBackendKind): World {
    const world = new World({platform: new MemoryPlatform()});
    insertRenderBackendMarker(world, backend);
    createSystems(world, [EditorAppLookSystem, EditorAppLookDetailsSystem]);
    return world;
}

function settled(world: World): World {
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return world;
}

function has(world: World, entity: Entity, ctor: ComponentCtor<Component>): boolean {
    return world.entityManager.hasComponent(entity, ctor);
}

function cssRems(selector: string, property: string): number[] {
    const block = new RegExp(`\\n${selector.replace(/\./g, "\\.")} \\{([^}]*)\\}`).exec(readFileSync(DOM_EDITOR_CSS, "utf8"))?.[1] ?? "";
    const declaration = new RegExp(`\\n\\s*${property}: ([^;]+);`).exec(block)?.[1] ?? "";
    return [...declaration.matchAll(REM_PATTERN)].map(match => Number(match[1]));
}

function cssRem(selector: string, property: string, index: number = FIRST): number {
    return cssRems(selector, property)[index];
}

describe("the window look's details (hairlines, corners, checkboxes, see-through, default text colour)", () => {
    test("the shapes come from the DOM editor's stylesheet", () => {
        expect([cssRem("button", "border-radius"), cssRem(".field-input", "border-radius"), cssRem(".editor-modal", "border-radius"), cssRem(".popup-menu", "border-radius")])
            .toEqual([EDITOR_CSS_REM.buttonRadius, EDITOR_CSS_REM.fieldRadius, EDITOR_CSS_REM.modalRadius, EDITOR_CSS_REM.menuRadius]);
        const tabPadding = cssRems(".dock-tab", "padding");
        expect([cssRem("button", "padding", SECOND), cssRem(".field-input", "padding", SECOND), tabPadding[tabPadding.length - 1], cssRem(".dock-tab-close", "padding")])
            .toEqual([EDITOR_CSS_REM.buttonPaddingX, EDITOR_CSS_REM.fieldPaddingX, EDITOR_CSS_REM.tabPaddingLeft, EDITOR_CSS_REM.tabClosePaddingX]);
        expect([cssRem(".popup-menu", "padding"), cssRem(".popup-menu-item", "border-radius"), cssRem(".popup-menu-item", "padding", SECOND)])
            .toEqual([EDITOR_CSS_REM.menuPadding, EDITOR_CSS_REM.menuItemRadius, EDITOR_CSS_REM.menuItemPaddingX]);
        expect([cssRem(".popup-menu-item", "gap"), cssRem(".popup-menu", "min-width")]).toEqual([EDITOR_CSS_REM.menuItemGap, EDITOR_CSS_REM.menuMinWidth]);
        expect(cssRem(".field-input.color", "width")).toBe(EDITOR_CSS_REM.colorInputWidth);
        const colorTheme = windowColorFieldTheme();
        expect([colorTheme.showsHex, colorTheme.swatchColumns]).toEqual([false, WINDOW_SHAPES.colorSwatchColumns]);
        expect([cssRem(".project-item .file-icon", "min-width"), cssRem(".project-item .file-icon", "height"), cssRem(".file-icon", "border-radius"), cssRem(".project-item", "border-radius")])
            .toEqual([EDITOR_CSS_REM.badgeWidth, EDITOR_CSS_REM.badgeHeight, EDITOR_CSS_REM.badgeRadius, EDITOR_CSS_REM.projectItemRadius]);
    });

    test("the DOM's primary button colour is the window look's, and dropdowns take the field colours without a focus fill", () => {
        expect(/\nbutton\.primary \{[^}]*background: #([0-9a-f]{6});/.exec(readFileSync(DOM_EDITOR_CSS, "utf8"))?.[1]).toBe(TextColor.rgbOf(EDITOR_CSS_RULE_COLORS.primaryButtonBackground).toString(HEX_RADIX));
        const world = lookWorld("pixels");
        const dropdown = world.entityManager.createEntity("select", [new UiDropdown()]);
        settled(world);
        const button = world.entityManager.getComponent<UiButton>(dropdown, UiButton)!;
        expect([button.background, button.hoveredBackground, button.focusedBackground, button.borderColor]).toEqual([css.background, css.background, css.background, css.border]);
        const cells = lookWorld("cells");
        const plain = cells.entityManager.createEntity("select", [new UiDropdown()]);
        settled(cells);
        expect(cells.entityManager.getComponent<UiButton>(plain, UiButton)!.background).toBe(TextColor.DEFAULT);
    });

    test("the window look's list, removal and component menu glyphs are the DOM editor's; cells keeps terminal-safe ones", () => {
        const domSource = (file: string): string => readFileSync(join(DOM_EDITOR_PAGE, file), "utf8");
        const domText = (file: string, name: string): string | undefined => new RegExp(`const ${name} = "([^"]+)";`).exec(domSource(file))?.[1];
        const window = editorAppLookOf(settled(lookWorld("pixels"))).glyphs, cells = editorAppLookOf(settled(lookWorld("cells"))).glyphs;
        expect([window.moveUp, window.moveDown, window.removeItem])
            .toEqual([domText("compoundFieldEditors.ts", "MOVE_UP_TEXT"), domText("compoundFieldEditors.ts", "MOVE_DOWN_TEXT"), domText("compoundFieldEditors.ts", "REMOVE_TEXT")]);
        expect(domSource("inspectorView.ts").includes(`className: "component-menu", text: "${window.componentMenu}"`)).toBe(true);
        expect([cells.moveUp, cells.moveDown, cells.componentMenu]).toEqual(["^", "v", "…"]);
    });

    test("pixels installs box paint with the window rules, checkboxes and the DOM text colour; cells installs none of them", () => {
        const window = settled(lookWorld("pixels"));
        expect([window.tryGetSystem(UiBoxPaintSystem) !== undefined, window.tryGetSystem(UiCheckboxSystem) !== undefined]).toEqual([true, true]);
        expect(window.resources.get(UiBoxPaintRules).rules.length).toBeGreaterThan(0);
        expect(window.resources.get(UiFontTextSettings).defaultForeground).toBe(css.text);
        const cells = settled(lookWorld("cells"));
        expect([cells.tryGetSystem(UiBoxPaintSystem), cells.resources.tryGet(UiBoxPaintRules)]).toEqual([undefined, undefined]);
    });

    test("window themes hand borders to hairlines: unit borders off, DOM corners on, tabs underline instead of a raised title", () => {
        const resources = settled(lookWorld("pixels")).resources;
        const button = resources.get(UiButtonTheme), tabs = resources.get(UiTabsTheme);
        expect([button.border, button.cornerRadius, resources.get(UiToggleTheme).look]).toEqual(["none", WINDOW_SHAPES.buttonRadius, "checkbox"]);
        expect([tabs.activeBackground, tabs.activeUnderlineColor, tabs.stripBorderColor]).toEqual([TextColor.DEFAULT, css.accent, css.border]);
    });

    test("bars get an underline, fields DOM corners and side padding, modal dialogs an outline", () => {
        const world = lookWorld("pixels"), entityManager = world.entityManager;
        const bar = entityManager.createEntity("bar", [Object.assign(new EditorAppLookRole(), {role: "bar"}), new UiBox()]);
        const field = entityManager.createEntity("field", [Object.assign(new EditorAppLookRole(), {role: "field"}), new UiBox(), new UiTextField()]);
        const dialog = entityManager.createEntity("dialog", [new UiBox(), new UiButton()]);
        const modal = entityManager.createEntity("modal", [new UiModal(), new Children(dialog)]);
        entityManager.addComponent(dialog, new Parent(modal));
        settled(world);
        expect([has(world, bar, UiBoxPaint), has(world, dialog, UiBoxPaint)]).toEqual([true, true]);
        expect(entityManager.getComponent<UiBoxPaint>(bar, UiBoxPaint)!.hairlineEdges).toBe("bottom");
        const layout = entityManager.getComponent<UiLayout>(field, UiLayout);
        expect([entityManager.getComponent<UiBox>(field, UiBox)!.cornerRadius, layout?.paddingLeft, layout?.paddingRight]).toEqual([WINDOW_SHAPES.fieldRadius, WINDOW_SHAPES.fieldPaddingX, WINDOW_SHAPES.fieldPaddingX]);
    });

    test("a dialog's outline is there in the first frame that renders the dialog", () => {
        const world = lookWorld("pixels"), entityManager = world.entityManager;
        createSystems(world, [RenderedOutlineProbeSystem]);
        world.step();
        const dialog = entityManager.createEntity("dialog", [new UiBox(), new UiButton()]);
        entityManager.createEntity("modal", [new UiModal(), new Children(dialog)]);
        RenderedOutlineProbeSystem.watched = dialog;
        world.step();
        RenderedOutlineProbeSystem.watched = undefined;
        expect(RenderedOutlineProbeSystem.outlinedWhenRendered).toEqual([true]);
    });

    test("every text field box takes the DOM field corners unless it is already rounded", () => {
        const world = lookWorld("pixels"), entityManager = world.entityManager;
        const vectorPart = entityManager.createEntity("vectorPart", [new UiTextField(), new UiBox()]);
        const rounded = entityManager.createEntity("rounded", [new UiTextField(), Object.assign(new UiBox(), {cornerRadius: ROUNDED_ELSEWHERE})]);
        world.step();
        expect([entityManager.getComponent<UiBox>(vectorPart, UiBox)!.cornerRadius, entityManager.getComponent<UiBox>(rounded, UiBox)!.cornerRadius])
            .toEqual([WINDOW_SHAPES.fieldRadius, ROUNDED_ELSEWHERE]);
        expect(entityManager.getComponent<UiLayout>(vectorPart, UiLayout)?.paddingLeft).toBe(WINDOW_SHAPES.fieldPaddingX);
    });

    test("look-only entities show in their own look and hide in the other", () => {
        for (const backend of ["pixels", "cells"] as const) {
            const world = lookWorld(backend), entityManager = world.entityManager;
            const windowOnly = entityManager.createEntity("windowOnly", [Object.assign(new EditorAppLookOnly(), {look: "window"})]);
            const cellsOnly = entityManager.createEntity("cellsOnly", [Object.assign(new EditorAppLookOnly(), {look: "cells"})]);
            settled(world);
            expect([entityManager.isEnabled(windowOnly), entityManager.isEnabled(cellsOnly)]).toEqual(backend === "pixels" ? [true, false] : [false, true]);
        }
    });
});

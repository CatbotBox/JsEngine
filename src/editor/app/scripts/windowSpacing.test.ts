import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children, Parent} from "@jsengine/engine/translation";
import {UI_MENU_CHECK_INDENTS, UiButton, UiDropdownTheme, UiFoldoutTheme, UiLayout, UiList, UiListRow, UiMenuTheme, UiSize, UiTabsTheme, UiTextField, UiTreeTheme, UiTreeView} from "@jsengine/engine/ui";
import {UiGrid} from "@jsengine/engine/ui/grid";
import {EditorAppConsoleRowPart} from "./components";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EDITOR_CSS_SPACING_REM as rem, WINDOW_SPACING} from "./editorCssSpacing";
import {EditorAppLookSpacing} from "./lookComponents";
import {EditorAppLookDetailsSystem} from "./lookDetailsSystem";
import {lookSpacingNamed} from "./lookSpacing";
import {EditorAppLookSpacingSystem} from "./lookSpacingSystem";
import {WINDOW_DROPDOWN_INDICATOR_ROOM} from "./windowControlThemes";

const DOM_EDITOR_CSS = join(__dirname, "..", "..", "launch", "editor.css");
const SETTLE_STEPS = 3;
const REM_PATTERN = /([\d.]+)rem/g;
const FIRST = 0, SECOND = 1, THIRD = 2, FOURTH = 3;
const SCENE_PADDING = 1;
const SCENE_GAP = 1;
const SCENE_ROW_HEIGHT = 5;
const SCENE_INDENT = 2;
const SCENE_CELL_WIDTH = 12;
const SCENE_PART_WIDTH = 12;
const FIXED_HEIGHT_ROWS = 1;
const NO_PADDING = 0;

function cssRems(selector: string, property: string): number[] {
    const block = new RegExp(`(?:^|\\n)${selector.replace(/[.:]/g, "\\$&")} \\{([^}]*)\\}`).exec(readFileSync(DOM_EDITOR_CSS, "utf8"))?.[1] ?? "";
    const declaration = new RegExp(`\\n\\s*${property}: ([^;]+);`).exec(block)?.[1] ?? "";
    return [...declaration.matchAll(REM_PATTERN)].map(match => Number(match[1]));
}

function spacingWorld(backend: RenderBackendKind): World {
    const world = new World({platform: new MemoryPlatform()});
    insertRenderBackendMarker(world, backend);
    createSystems(world, [EditorAppLookSystem, EditorAppLookDetailsSystem, EditorAppLookSpacingSystem]);
    return world;
}

function settled(world: World): World {
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return world;
}

function component<T extends Component>(world: World, entity: Entity, ctor: ComponentCtor<T>): T {
    const found = world.entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function spaced(spacing: string): EditorAppLookSpacing {
    return Object.assign(new EditorAppLookSpacing(), {spacing});
}

function sceneLayout(): UiLayout {
    return Object.assign(new UiLayout(), {direction: "row", gap: SCENE_GAP, paddingLeft: SCENE_PADDING, paddingRight: SCENE_PADDING});
}

describe("the window look's spacing (the DOM editor's paddings, gaps and row heights)", () => {
    test("the spacing comes from the DOM editor's stylesheet", () => {
        expect([cssRems(":root", "--menubar-height")[FIRST], cssRems(":root", "--toolbar-height")[FIRST], cssRems(":root", "--tab-height")[FIRST]])
            .toEqual([rem.menuBarHeight, rem.toolbarHeight, rem.tabHeight]);
        expect([cssRems(".menu-bar-item", "padding"), cssRems("button", "padding")[FIRST], cssRems(".field-input", "padding")[FIRST], cssRems(".tree-row", "height")[FIRST]])
            .toEqual([[rem.menuBarItemPaddingY, rem.menuBarItemPaddingX], rem.buttonPaddingY, rem.fieldPaddingY, rem.treeRowHeight]);
        expect(cssRems(".panel-header", "padding")).toEqual([rem.panelHeaderPaddingTop, rem.panelHeaderPaddingRight, rem.panelHeaderPaddingBottom, rem.panelHeaderPaddingLeft]);
        expect([cssRems(".entity-header", "padding"), cssRems(".entity-header", "gap")[FIRST]]).toEqual([[rem.entityHeaderPaddingY, rem.entityHeaderPaddingX], rem.entityHeaderGap]);
        const header = cssRems(".component-header", "padding");
        expect([header[FIRST], header[SECOND], header[FOURTH], cssRems(".component-toggle", "padding")]).toEqual([rem.componentHeaderPaddingY, rem.componentHeaderPaddingRight,
            rem.componentHeaderPaddingLeft, [rem.componentTogglePaddingY, rem.componentTogglePaddingX]]);
        expect([cssRems(".field-row", "margin-top")[FIRST], cssRems(".field-row", "gap")[FIRST], cssRems(".field-row", "grid-template-columns")[FIRST]])
            .toEqual([rem.fieldRowMarginTop, rem.fieldColumnGap, rem.fieldLabelWidth]);
        expect([cssRems(".editor-modal.project-settings-dialog", "width")[FIRST], cssRems(".settings-form-row", "grid-template-columns")[FIRST], cssRems(".settings-form-row", "gap")[FIRST],
            cssRems(".settings-form-row", "margin-top")[FIRST], cssRems(".settings-form-control", "gap")[FIRST], cssRems(".settings-section-title", "margin")[FIRST]])
            .toEqual([rem.settingsDialogWidth, rem.settingsLabelWidth, rem.settingsColumnGap, rem.settingsRowMarginTop, rem.settingsControlGap, rem.settingsSectionMarginTop]);
        expect([cssRems(".console-entry", "padding"), cssRems(".console-entry", "gap")[FIRST], cssRems(".project-folder-row", "padding")])
            .toEqual([[rem.consoleEntryPaddingY, rem.consoleEntryPaddingX], rem.consoleEntryGap, [rem.folderRowPaddingY, rem.folderRowPaddingX]]);
        const body = cssRems(".component-body", "padding");
        expect([body[SECOND], body[THIRD], cssRems(".popup-menu-item", "padding")[FIRST], cssRems(".popup-menu-separator", "margin")[FIRST]])
            .toEqual([rem.componentBodyPaddingX, rem.componentBodyPaddingBottom, rem.menuItemPaddingY, rem.menuSeparatorMarginY]);
        expect([cssRems(".editor-modal", "padding")[FIRST], cssRems(".editor-modal", "gap")[FIRST], cssRems(".project-body", "grid-template-columns")[SECOND]])
            .toEqual([rem.modalPadding, rem.modalGap, rem.folderTreeWidth]);
        expect([cssRems(".editor-modal", "width")[FIRST], cssRems(".editor-modal-field", "gap")[FIRST]]).toEqual([rem.modalWidth, rem.modalFieldGap]);
        expect([cssRems(".add-component", "margin"), cssRems(".add-component-button", "min-width")[FIRST]])
            .toEqual([[rem.addComponentMarginTop, rem.addComponentMarginX], rem.addComponentButtonMinWidth]);
    });

    test("unknown spacing names fail with the known ones listed", () => {
        expect(lookSpacingNamed("toolbar")).toBe("toolbar");
        expect(() => lookSpacingNamed("sidebar")).toThrow("menuBar");
    });

    test("spaced nodes take the window spacing for their layout, list rows, tree indent, grid cells and buttons; cells keeps the scene's values", () => {
        for (const backend of ["pixels", "cells"] as const) {
            const world = spacingWorld(backend), entityManager = world.entityManager;
            const header = entityManager.createEntity("header", [spaced("panelHeader"), sceneLayout()]);
            const button = entityManager.createEntity("button", [new UiButton(), new Parent(header)]);
            entityManager.addComponent(header, new Children(button));
            const tree = entityManager.createEntity("tree", [spaced("hierarchyTree"), Object.assign(new UiList(), {rowHeight: SCENE_ROW_HEIGHT}), Object.assign(new UiTreeView(), {indentColumns: SCENE_INDENT})]);
            const row = entityManager.createEntity("row", [Object.assign(new UiListRow(), {list: tree}), sceneLayout()]);
            const grid = entityManager.createEntity("grid", [spaced("projectGrid"), new UiList(), Object.assign(new UiGrid(), {cellWidth: SCENE_CELL_WIDTH})]);
            const time = entityManager.createEntity("time", [Object.assign(new EditorAppConsoleRowPart(), {part: "time"}), Object.assign(new UiSize(), {widthMode: "fixed", width: SCENE_PART_WIDTH})]);
            settled(world);
            const layout = component(world, header, UiLayout), rowLayout = component(world, row, UiLayout), buttonWidget = component(world, button, UiButton);
            const shown = [layout.paddingTop, layout.paddingLeft, layout.gap, buttonWidget.paddingX, component(world, tree, UiList).rowHeight, component(world, tree, UiTreeView).indentColumns,
                rowLayout.paddingLeft, rowLayout.paddingTop, component(world, grid, UiGrid).cellWidth, component(world, time, UiSize).width];
            expect(shown).toEqual(backend === "pixels"
                ? [WINDOW_SPACING.panelHeaderPaddingTop, WINDOW_SPACING.panelHeaderPaddingLeft, WINDOW_SPACING.panelHeaderGap, WINDOW_SPACING.panelHeaderButtonPaddingX,
                    WINDOW_SPACING.treeRowHeight, WINDOW_SPACING.hierarchyIndent, WINDOW_SPACING.hierarchyBaseIndent, WINDOW_SPACING.treeRowPaddingY, WINDOW_SPACING.projectGridCellWidth,
                    WINDOW_SPACING.consoleTimeWidth]
                : [NO_PADDING, SCENE_PADDING, SCENE_GAP, undefined, SCENE_ROW_HEIGHT, SCENE_INDENT, SCENE_PADDING, NO_PADDING, SCENE_CELL_WIDTH, SCENE_PART_WIDTH]);
        }
    });

    test("window text fields get the DOM field's vertical padding, except fields of a fixed height such as a rename field", () => {
        const world = spacingWorld("pixels"), entityManager = world.entityManager;
        const field = entityManager.createEntity("field", [new UiTextField()]);
        const rename = entityManager.createEntity("rename", [new UiTextField(), Object.assign(new UiSize(), {heightMode: "fixed", height: FIXED_HEIGHT_ROWS})]);
        settled(world);
        expect([component(world, field, UiLayout).paddingTop, component(world, field, UiLayout).paddingBottom, component(world, rename, UiLayout).paddingTop])
            .toEqual([WINDOW_SPACING.fieldPaddingY, WINDOW_SPACING.fieldPaddingY, NO_PADDING]);
    });

    test("the window themes pad menus, menu bar titles, tabs and component headers like the DOM, draw a hairline separator, indent only checkable menu rows and keep room for the drawn chevron", () => {
        const resources = settled(spacingWorld("pixels")).resources;
        const menu = resources.get(UiMenuTheme), tabs = resources.get(UiTabsTheme), foldout = resources.get(UiFoldoutTheme), tree = resources.get(UiTreeTheme);
        expect([menu.rowPaddingY, menu.titlePaddingY, menu.separatorRows, menu.separatorLineRows, menu.separatorGlyph, menu.checkIndent])
            .toEqual([WINDOW_SPACING.menuRowPaddingY, WINDOW_SPACING.menuTitlePaddingY, WINDOW_SPACING.menuSeparatorRows, WINDOW_SPACING.menuSeparatorLineRows, "", UI_MENU_CHECK_INDENTS.row]);
        expect([tabs.paddingY, tabs.stripPaddingX, foldout.headerPaddingLeft, foldout.headerPaddingY])
            .toEqual([WINDOW_SPACING.tabPaddingY, WINDOW_SPACING.tabStripPaddingX, WINDOW_SPACING.componentHeaderPaddingLeft, WINDOW_SPACING.componentHeaderPaddingY]);
        expect([tree.disclosureColumns, tree.badgeMinWidth, resources.get(UiDropdownTheme).indicator]).toEqual([WINDOW_SPACING.treeDisclosureColumns, WINDOW_SPACING.folderBadgeMinWidth, WINDOW_DROPDOWN_INDICATOR_ROOM]);
    });
});

import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiButton, UiLayout, UiList, UiListRow, UiSize, UiTextField, UiTreeView} from "@jsengine/engine/ui";
import {UiGrid} from "@jsengine/engine/ui/grid";
import {EditorAppConsoleRowPart} from "./components";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {WINDOW_SPACING} from "./windowSpacing";
import {EditorAppLookSpacing} from "./lookComponents";
import {EditorAppLookDetailsSystem} from "./lookDetailsSystem";
import {lookSpacingNamed} from "./lookSpacing";
import {EditorAppLookSpacingSystem} from "./lookSpacingSystem";

const SETTLE_STEPS = 3;
const SCENE_PADDING = 1;
const SCENE_GAP = 1;
const SCENE_ROW_HEIGHT = 5;
const SCENE_INDENT = 2;
const SCENE_CELL_WIDTH = 12;
const SCENE_PART_WIDTH = 12;
const FIXED_HEIGHT_ROWS = 1;
const NO_PADDING = 0;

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

describe("the window look's spacing (paddings, gaps and row heights)", () => {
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

    test("window text fields get vertical padding, except fields of a fixed height such as a rename field", () => {
        const world = spacingWorld("pixels"), entityManager = world.entityManager;
        const field = entityManager.createEntity("field", [new UiTextField()]);
        const rename = entityManager.createEntity("rename", [new UiTextField(), Object.assign(new UiSize(), {heightMode: "fixed", height: FIXED_HEIGHT_ROWS})]);
        settled(world);
        expect([component(world, field, UiLayout).paddingTop, component(world, field, UiLayout).paddingBottom, component(world, rename, UiLayout).paddingTop])
            .toEqual([WINDOW_SPACING.fieldPaddingY, WINDOW_SPACING.fieldPaddingY, NO_PADDING]);
    });
});

import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, inputMapOf, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, InputMap} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {findDockStack, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UiDock, UiList, UiListRow, UiListState, UiSize, UiText} from "@jsengine/engine/ui";
import {UI_GRID_SYSTEMS, UiGrid} from "@jsengine/engine/ui/grid";
import {GalleryDock, GalleryGrid, GalleryList} from "./components";
import {galleryDockLayout, GRID_PANEL, ROWS_PANEL} from "./galleryDockLayout";
import {GalleryGridToggleSystem} from "./galleryGrid";
import {galleryCellLabel, GalleryRowLabelSystem} from "./galleryRowLabels";
import {projectInputActionNames} from "../generated/inputActions";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const SETTLE_STEPS = 3;
const CELL_WIDTH = 10;
const CELL_HEIGHT = 3;
const GRID_WIDTH = 41;
const GRID_COLUMNS = 4;
const CELL_COUNT = 40;
const LABELLED_CELLS = 2;
const ROWS_STACK = "stack-2";

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function gridKeys(): InputMap {
    const unbound = Object.fromEntries(Object.values(projectInputActionNames).map(name => [name, {}]));
    return inputMapOf({...unbound, grid: {keys: [Key.F7]}});
}

describe("the gallery's Grid panel", () => {
    let world: World;
    let dock: Entity;
    let grid: Entity;

    function frame(...events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.resources.insert(gridKeys());
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_GRID_SYSTEMS, GalleryGridToggleSystem, GalleryRowLabelSystem]);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        dock = entityManager.createEntity("dock", [Object.assign(new UiDock(), {layout: galleryDockLayout()}), new GalleryDock()]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: GRID_WIDTH, height: SCREEN_HEIGHT});
        grid = entityManager.createEntity("grid", [Object.assign(new UiGrid(), {cellWidth: CELL_WIDTH}), Object.assign(new UiList(), {rowCount: CELL_COUNT, rowHeight: CELL_HEIGHT}),
            size, new GalleryList(), new GalleryGrid()]);
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    });

    test("F7 opens the Grid panel as a tab beside Rows and closes it again", () => {
        const rowsStack = (): readonly string[] => findDockStack(world.entityManager.getComponent<UiDock>(dock, UiDock)!.layout, ROWS_STACK)?.panels ?? [];
        const shown = [rowsStack().includes(GRID_PANEL)];
        frame(...tap(Key.F7));
        shown.push(rowsStack().includes(GRID_PANEL) && rowsStack().includes(ROWS_PANEL));
        frame(...tap(Key.F7));
        shown.push(rowsStack().includes(GRID_PANEL));
        expect(shown).toEqual([false, true, false]);
    });

    test("the cells lay out four to a line and show their four-digit number", () => {
        expect(world.entityManager.getComponent<UiListState>(grid, UiListState)!.columns).toBe(GRID_COLUMNS);
        const labels: string[] = [];
        new EntityQuery(world, [UiListRow, UiText]).stream({read: {row: UiListRow, text: UiText}}).forEach(({row, text}) => {
            if (row.list === grid && row.index < LABELLED_CELLS) labels[row.index] = text.text;
        });
        expect(labels).toEqual([galleryCellLabel(0), galleryCellLabel(1)]);
        expect(galleryCellLabel(7)).toBe("0007");
    });
});

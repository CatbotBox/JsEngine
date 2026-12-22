import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, ENTITIES_INCLUDING_DISABLED, EntityQuery, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiList} from "../list/uiList";
import {UiListRow} from "../list/uiListRow";
import {selectListRow} from "../list/uiListSelecting";
import {UiListSelection} from "../list/uiListSelection";
import {UiListState} from "../list/uiListState";
import {UI_LIST_SYSTEMS} from "../list/uiListLookSystem";
import {UiRect} from "../node/uiRect";
import {UiScroll} from "../node/uiScroll";
import {UI_SCROLL_LAYOUT_SYSTEMS} from "../node/uiScrollLayoutSystem";
import {UiSize} from "../node/uiSize";
import {gridColumnsFor, UiGrid} from "./uiGrid";
import {UI_GRID_SYSTEMS} from "./uiGridSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const CELL_WIDTH = 10;
const CELL_HEIGHT = 3;
const GRID_WIDTH = 43;
const NARROW_GRID_WIDTH = 23;
const GRID_HEIGHT = 9;
const ITEM_COUNT = 100;
const COLUMNS = 4;
const NARROW_COLUMNS = 2;
const POOLED_LINES = 8;
const SETTLE_STEPS = 3;
const REVEALED_ITEM = 60;
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const ENABLED_ONLY = {includeEntity: true as const};

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

describe("gridColumnsFor", () => {
    test("fits as many whole cells as the width holds, and never fewer than one", () => {
        expect([gridColumnsFor(42, CELL_WIDTH), gridColumnsFor(40, CELL_WIDTH), gridColumnsFor(9, CELL_WIDTH), gridColumnsFor(0, CELL_WIDTH)]).toEqual([4, 4, 1, 1]);
    });
});

describe("UiGridSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let rows: EntityQuery;
    let grid: Entity;

    function frame(...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function cellEntities(options: typeof ENABLED_ONLY | typeof ENTITIES_INCLUDING_DISABLED): Entity[] {
        const found: Entity[] = [];
        rows.stream({read: {row: UiListRow}}, options).forEach(({entity, row}) => {
            if (row.list === grid) found.push(entity);
        });
        return found;
    }

    function shownCells(): number[] {
        return cellEntities(ENABLED_ONLY).map(entity => component(entityManager, entity, UiListRow).index).sort((a, b) => a - b);
    }

    function cellRect(index: number): {x: number, y: number, width: number, height: number} {
        const cell = cellEntities(ENABLED_ONLY).find(entity => component(entityManager, entity, UiListRow).index === index);
        if (cell === undefined) throw new Error(`no shown cell holds item ${index}`);
        const rect = component(entityManager, cell, UiRect);
        return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
    }

    function press(index: number, modifiers: Modifiers = NO_MODIFIERS): void {
        const rect = cellRect(index);
        const x = rect.x + 1, y = rect.y + 1;
        frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...modifiers});
        frame({type: "pointerUp", button: PointerButton.Left, x, y, ...modifiers});
    }

    function keys(key: Key): void {
        frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS});
        frame();
    }

    function gridOf(count: number, width: number = GRID_WIDTH): Entity {
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height: GRID_HEIGHT});
        const list = Object.assign(new UiList(), {rowCount: count, rowHeight: CELL_HEIGHT, selection: "multi"});
        return entityManager.createEntity("grid", [Object.assign(new UiGrid(), {cellWidth: CELL_WIDTH}), list, size]);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_GRID_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        rows = new EntityQuery(world, [UiListRow]);
        const screenSize = component(entityManager, entityManager.createEntity("camera", [new Camera()]), ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        grid = gridOf(ITEM_COUNT);
        settle();
    });

    test("the columns follow the content width, and each item sits in a fixed-width cell at its column and line", () => {
        const state = component(entityManager, grid, UiListState);
        expect([state.columns, state.columnWidth]).toEqual([COLUMNS, CELL_WIDTH]);
        expect(cellRect(5)).toEqual({x: CELL_WIDTH, y: CELL_HEIGHT, width: CELL_WIDTH, height: CELL_HEIGHT});
        expect(component(entityManager, grid, UiScroll).contentHeight).toBe(Math.ceil(ITEM_COUNT / COLUMNS) * CELL_HEIGHT);
    });

    test("only the cells of the shown lines plus overscan are pooled, and scrolling to the end recycles them over the last items", () => {
        expect([cellEntities(ENTITIES_INCLUDING_DISABLED).length, shownCells()]).toEqual([POOLED_LINES * COLUMNS, [...Array(POOLED_LINES * COLUMNS).keys()]]);
        const pool = new Set(cellEntities(ENTITIES_INCLUDING_DISABLED));
        component(entityManager, grid, UiScroll).scrollY = ITEM_COUNT * CELL_HEIGHT;
        settle();
        const lastPooled = [...Array(POOLED_LINES * COLUMNS).keys()].map(slot => ITEM_COUNT - POOLED_LINES * COLUMNS + slot);
        expect(shownCells()).toEqual(lastPooled);
        expect(new Set(cellEntities(ENTITIES_INCLUDING_DISABLED))).toEqual(pool);
    });

    test("a partly filled last line shows only the items that exist", () => {
        entityManager.destroyEntity(grid);
        grid = gridOf(COLUMNS + NARROW_COLUMNS);
        settle();
        expect(shownCells()).toEqual([0, 1, 2, 3, 4, 5]);
        expect(cellRect(5)).toEqual({x: CELL_WIDTH, y: CELL_HEIGHT, width: CELL_WIDTH, height: CELL_HEIGHT});
    });

    test("narrowing the grid re-flows the cells into fewer columns", () => {
        component(entityManager, grid, UiSize).width = NARROW_GRID_WIDTH;
        settle();
        expect(component(entityManager, grid, UiListState).columns).toBe(NARROW_COLUMNS);
        expect(cellRect(5)).toEqual({x: CELL_WIDTH, y: 2 * CELL_HEIGHT, width: CELL_WIDTH, height: CELL_HEIGHT});
    });

    test("left and right step one item, up and down a whole line, and Shift+click selects the items between", () => {
        world.resources.getOrCreate(UiFocus).focus(grid);
        press(5);
        keys(Key.Right);
        keys(Key.Down);
        const cursorAfterRightDown = component(entityManager, grid, UiListSelection).cursor;
        keys(Key.Left);
        keys(Key.Up);
        expect([cursorAfterRightDown, component(entityManager, grid, UiListSelection).cursor]).toEqual([6 + COLUMNS, 5]);
        press(2);
        press(9, SHIFT);
        expect(component(entityManager, grid, UiListSelection).selected).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    });

    test("revealing an item scrolls its line into view", () => {
        selectListRow(world, grid, REVEALED_ITEM);
        settle();
        const lineTop = Math.floor(REVEALED_ITEM / COLUMNS) * CELL_HEIGHT;
        expect(component(entityManager, grid, UiScroll).scrollY).toBe(lineTop + CELL_HEIGHT - GRID_HEIGHT);
        expect(shownCells().includes(REVEALED_ITEM)).toBe(true);
    });
});

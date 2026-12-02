import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, EntityQuery, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import type {UiDropZone} from "../tree/hierarchyDrop";
import {UiBox} from "../node/uiBox";
import {UI_DRAG_PHASES, UiDragDrop} from "./uiDragDrop";
import {UI_DRAG_DROP_SYSTEMS} from "./uiDragDropSystems";
import {UI_DRAG_START_DISTANCE_UNITS} from "./uiDragDropSystem";
import {UiDraggable} from "./uiDraggable";
import {UiDropTarget} from "./uiDropTarget";
import {UiDropValidators} from "./uiDropValidators";
import {UiEvents} from "./uiEvents";
import type {UiEvent, UiEventType} from "./uiEvents";
import {UI_INPUT_SYSTEMS} from "./uiInputSystems";
import {UiInteractable} from "./uiInteractable";
import {DEFAULT_LIST_ROW_HEIGHT_UNITS, UiList} from "../list/uiList";
import {UiListRow} from "../list/uiListRow";
import {selectListRows} from "../list/uiListSelecting";
import {UiListSelection} from "../list/uiListSelection";
import {UI_LIST_SYSTEMS} from "../list/uiListSystems";
import {UiOffset} from "../node/uiOffset";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const LIST_WIDTH = 20;
const VIEWPORT_ROWS = 5;
const ROW_COUNT = 100;
const SHORT_ROW_COUNT = 3;
const BASKET_X = 24;
const BASKET_SIZE = 4;
const ACORN_Y = 6;
const SETTLE_STEPS = 3;
const SCROLLED_ROWS = 40;
const ROW_X_OFFSET = 1;
const TOP_EDGE = 0.1;
const MIDDLE = 0.5;
const UPPER_MIDDLE = 0.4;
const BOTTOM_EDGE = 0.9;
const BELOW_ROWS = 1;
const WHEEL_DOWN = -1;
const FRUIT = "fruit";
const NUT = "nut";
const ENABLED_ONLY = {includeEntity: true as const};

interface DragRecord {
    readonly type: UiEventType;
    readonly target: Entity;
    readonly origin: Entity;
    readonly index: number;
    readonly zone?: UiDropZone;
}

interface Point {
    readonly x: number;
    readonly y: number;
}

function dragRecordOf(event: UiEvent): DragRecord | undefined {
    switch (event.type) {
        case "dragStart":
            return {type: event.type, target: event.target, origin: event.origin, index: event.index};
        case "dragOver":
        case "drop":
            return {type: event.type, target: event.target, origin: event.origin, index: event.index, zone: event.zone};
        case "dragCancel":
            return {type: event.type, target: event.target, origin: event.origin, index: NO_ROW_INDEX};
        default:
            return undefined;
    }
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height});
}

function placedAt(x: number, y: number): UiOffset {
    return Object.assign(new UiOffset(), {x, y});
}

describe("UiDragDropSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let names: Entity;
    let basket: Entity;
    let acorn: Entity;
    let records: DragRecord[] = [];

    function frame(...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
        const uiEvents = world.resources.get(UiEvents);
        for (const event of uiEvents.events) {
            const record = dragRecordOf(event);
            if (record !== undefined) records.push(record);
        }
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function session(): UiDragDrop {
        return world.resources.get(UiDragDrop);
    }

    function rowShowing(index: number): Entity {
        let found: Entity | undefined;
        new EntityQuery(world, [UiListRow]).stream({read: {row: UiListRow}}, ENABLED_ONLY).forEach(({entity, row}) => {
            if (row.list === names && row.index === index) found = entity;
        });
        if (found === undefined) throw new Error(`no shown row holds index ${index}`);
        return found;
    }

    function onRow(index: number, fraction: number = MIDDLE): Point {
        const rect = component(entityManager, rowShowing(index), UiRect);
        return {x: rect.x + ROW_X_OFFSET, y: rect.y + rect.height * fraction};
    }

    function within(entity: Entity): Point {
        const rect = component(entityManager, entity, UiRect);
        return {x: rect.x + rect.width * MIDDLE, y: rect.y + rect.height * MIDDLE};
    }

    function down(point: Point): void {
        frame({type: "pointerMove", ...point, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, ...point, ...NO_MODIFIERS});
    }

    function move(point: Point): void {
        frame({type: "pointerMove", ...point, ...NO_MODIFIERS});
    }

    function up(point: Point): void {
        frame({type: "pointerUp", button: PointerButton.Left, ...point, ...NO_MODIFIERS});
    }

    function tapEscape(): void {
        frame({type: "keyDown", key: Key.Escape, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key: Key.Escape, ...NO_MODIFIERS});
    }

    function typesSeen(): UiEventType[] {
        return records.map(record => record.type);
    }

    function dropTargetOf(entity: Entity): UiDropTarget {
        return component(entityManager, entity, UiDropTarget);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        names = entityManager.createEntity("names", [
            Object.assign(new UiList(), {rowCount: ROW_COUNT, selection: "multi"}),
            fixedSize(LIST_WIDTH, VIEWPORT_ROWS),
            Object.assign(new UiDraggable(), {kind: FRUIT, data: "basket fruit"}),
            Object.assign(new UiDropTarget(), {accepts: [FRUIT]}),
        ]);
        basket = entityManager.createEntity("basket", [fixedSize(BASKET_SIZE, BASKET_SIZE), placedAt(BASKET_X, 0), Object.assign(new UiDropTarget(), {accepts: [NUT], zones: "onto"})]);
        acorn = entityManager.createEntity("acorn", [fixedSize(BASKET_SIZE, 1), placedAt(BASKET_X, ACORN_Y), Object.assign(new UiBox(), {background: TextColor.YELLOW}), Object.assign(new UiDraggable(), {kind: NUT})]);
        records = [];
        settle();
    });

    test("a press that moves no further than the start distance starts no drag, and a plain press on a row of a multi-selection still selects only that row on release", () => {
        selectListRows(world, names, [1, 2, 3]);
        settle();
        const start = onRow(2);
        down(start);
        expect([session().phase, session().source, session().sourceIndex, session().kind, session().data]).toEqual([UI_DRAG_PHASES.pending, names, 2, FRUIT, "basket fruit"]);
        move({x: start.x + UI_DRAG_START_DISTANCE_UNITS, y: start.y});
        up({x: start.x + UI_DRAG_START_DISTANCE_UNITS, y: start.y});
        expect([records, session().phase, component(entityManager, names, UiListSelection).selected]).toEqual([[], UI_DRAG_PHASES.idle, [2]]);
    });

    test("a drag past the start distance keeps a multi-selection and reports the row and zone under the pointer on pooled rows after scrolling, once per change", () => {
        component(entityManager, names, UiScroll).scrollY = SCROLLED_ROWS;
        settle();
        selectListRows(world, names, [SCROLLED_ROWS + 1, SCROLLED_ROWS + 2]);
        settle();
        down(onRow(SCROLLED_ROWS + 1));
        move(onRow(SCROLLED_ROWS + 3, TOP_EDGE));
        move(onRow(SCROLLED_ROWS + 3, UPPER_MIDDLE));
        move(onRow(SCROLLED_ROWS + 3, MIDDLE));
        move(onRow(SCROLLED_ROWS + 3, BOTTOM_EDGE));
        up(onRow(SCROLLED_ROWS + 3, BOTTOM_EDGE));
        expect(records).toEqual([
            {type: "dragStart", target: names, origin: names, index: SCROLLED_ROWS + 1},
            {type: "dragOver", target: names, origin: names, index: SCROLLED_ROWS + 3, zone: "before"},
            {type: "dragOver", target: names, origin: names, index: SCROLLED_ROWS + 3, zone: "onto"},
            {type: "dragOver", target: names, origin: names, index: SCROLLED_ROWS + 3, zone: "after"},
            {type: "drop", target: names, origin: names, index: SCROLLED_ROWS + 3, zone: "after"},
        ]);
        expect([session().phase, component(entityManager, names, UiListSelection).selected]).toEqual([UI_DRAG_PHASES.idle, [SCROLLED_ROWS + 1, SCROLLED_ROWS + 2]]);
    });

    test("only a drop target that accepts the dragged kind takes the drop, and a release over none cancels", () => {
        down(onRow(0));
        move(within(basket));
        up(within(basket));
        expect(typesSeen()).toEqual(["dragStart", "dragCancel"]);
        records = [];
        down(within(acorn));
        move(onRow(1));
        move(within(basket));
        up(within(basket));
        expect(records).toEqual([
            {type: "dragStart", target: acorn, origin: acorn, index: NO_ROW_INDEX},
            {type: "dragOver", target: basket, origin: acorn, index: NO_ROW_INDEX, zone: "onto"},
            {type: "drop", target: basket, origin: acorn, index: NO_ROW_INDEX, zone: "onto"},
        ]);
    });

    test("a target's zones narrow the zone: edges splits each row in halves, onto takes the whole row", () => {
        dropTargetOf(names).zones = "edges";
        down(onRow(0));
        move(onRow(2, UPPER_MIDDLE));
        move(onRow(2, MIDDLE));
        dropTargetOf(names).zones = "onto";
        move(onRow(3, TOP_EDGE));
        up(onRow(3, TOP_EDGE));
        expect(records.filter(record => record.type !== "dragStart").map(record => [record.index, record.zone])).toEqual([[2, "before"], [2, "after"], [3, "onto"], [3, "onto"]]);
    });

    test("a validator's veto marks the position refused and turns the release into a cancel", () => {
        const refusedRow = 2;
        world.resources.get(UiDropValidators).add({acceptsDrop: (_target, index) => index !== refusedRow});
        down(onRow(0));
        move(onRow(refusedRow));
        expect([session().target, session().targetIndex, session().accepted]).toEqual([names, refusedRow, false]);
        up(onRow(refusedRow));
        expect(typesSeen()).toEqual(["dragStart", "dragOver", "dragCancel"]);
    });

    test("below the last row the drop appends: no row index and the after zone", () => {
        component(entityManager, names, UiList).rowCount = SHORT_ROW_COUNT;
        settle();
        const lastRow = component(entityManager, rowShowing(SHORT_ROW_COUNT - 1), UiRect);
        const below = {x: lastRow.x + ROW_X_OFFSET, y: lastRow.y + lastRow.height + BELOW_ROWS};
        down(onRow(0));
        move(below);
        up(below);
        expect(records.slice(1)).toEqual([
            {type: "dragOver", target: names, origin: names, index: NO_ROW_INDEX, zone: "after"},
            {type: "drop", target: names, origin: names, index: NO_ROW_INDEX, zone: "after"},
        ]);
    });

    test("Esc cancels a drag, then the rest of the gesture neither moves nor drops it", () => {
        down(onRow(0));
        move(onRow(2));
        tapEscape();
        expect([typesSeen(), session().phase]).toEqual([["dragStart", "dragOver", "dragCancel"], UI_DRAG_PHASES.idle]);
        expect(records[2]).toEqual({type: "dragCancel", target: names, origin: names, index: NO_ROW_INDEX});
        move(onRow(3));
        up(onRow(3));
        expect(typesSeen()).toEqual(["dragStart", "dragOver", "dragCancel"]);
    });

    test("pressing the scrollbar and dragging its thumb scrolls the list and never starts a drag", () => {
        const scrollbar = {x: LIST_WIDTH - 1 + MIDDLE, y: MIDDLE};
        down(scrollbar);
        move({x: scrollbar.x, y: scrollbar.y + 2});
        up({x: scrollbar.x, y: scrollbar.y + 2});
        expect([records, session().phase, component(entityManager, names, UiScroll).scrollY > 0]).toEqual([[], UI_DRAG_PHASES.idle, true]);
    });

    test("the wheel during a drag moves the drop target to the row that scrolls under the still pointer, and the drop lands there", () => {
        down(onRow(0));
        const still = onRow(2);
        move(still);
        records = [];
        frame({type: "wheel", delta: WHEEL_DOWN, ...still, ...NO_MODIFIERS});
        settle();
        const scrolledRows = component(entityManager, names, UiScroll).scrollY / DEFAULT_LIST_ROW_HEIGHT_UNITS;
        const landed = 2 + scrolledRows;
        up(still);
        expect([scrolledRows > 0, records]).toEqual([true, [
            {type: "dragOver", target: names, origin: names, index: landed, zone: "onto"},
            {type: "drop", target: names, origin: names, index: landed, zone: "onto"},
        ]]);
    });

    test("removing UiDraggable turns off the drag interest the system declared, but keeps one another owner declared", () => {
        const declaredElsewhere = entityManager.createEntity("declaredElsewhere", [fixedSize(BASKET_SIZE, 1), Object.assign(new UiInteractable(), {drag: true}), new UiDraggable()]);
        settle();
        const dragOf = (entity: Entity) => component(entityManager, entity, UiInteractable).drag;
        expect([dragOf(acorn), dragOf(declaredElsewhere)]).toEqual([true, true]);
        entityManager.removeComponent(acorn, UiDraggable);
        entityManager.removeComponent(declaredElsewhere, UiDraggable);
        settle();
        expect([dragOf(acorn), dragOf(declaredElsewhere)]).toEqual([false, true]);
        entityManager.addComponent(acorn, new UiDraggable());
        settle();
        expect(dragOf(acorn)).toBe(true);
    });

    test("a source that is destroyed mid-drag ends the session without a drop", () => {
        down(within(acorn));
        move(within(basket));
        entityManager.destroyEntity(acorn);
        settle();
        expect([session().phase, session().source === NULL_ENTITY]).toEqual([UI_DRAG_PHASES.idle, false]);
        expect(typesSeen()).toEqual(["dragStart", "dragOver"]);
    });
});

import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform, MemoryTerminal} from "../../engine/testing/memoryPlatform";
import {createSystems, EntityQuery, World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Input} from "../../engine/input";
import {Camera} from "../../engine/rendering/camera";
import {ScreenSize} from "../../engine/rendering/screenSize";
import type {UiDropZone} from "../../engine/ui/tree/hierarchyDrop";
import {UI_DRAG_DROP_SYSTEMS} from "../../engine/ui/input/uiDragDropSystem";
import {UiDraggable} from "../../engine/ui/input/uiDraggable";
import {UiDropTarget} from "../../engine/ui/input/uiDropTarget";
import {UiEvents} from "../../engine/ui/input/uiEvents";
import {UI_INPUT_SYSTEMS} from "../../engine/ui/input/uiInputSystems";
import {UiList} from "../../engine/ui/list/uiList";
import {UiListRow} from "../../engine/ui/list/uiListRow";
import {UI_LIST_SYSTEMS} from "../../engine/ui/list/uiListLookSystem";
import {UiRect} from "../../engine/ui/node/uiRect";
import {UiSize} from "../../engine/ui/node/uiSize";
import {TerminalInput} from "./terminalInput";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 20;
const LIST_WIDTH = 20;
const LIST_HEIGHT = 18;
const ROW_COUNT = 5;
const ONE_CELL_ROWS = 1;
const THREE_CELL_ROWS = 3;
const SETTLE_STEPS = 3;
const ROW_COLUMN = 2;
const PRESSED_ROW = 0;
const TARGET_ROW = 2;
const TOP_CELL = 0;
const MIDDLE_CELL = 1;
const BOTTOM_CELL = 2;
const SGR_FIRST_CELL = 1;
const SGR_LEFT_BUTTON = 0;
const SGR_LEFT_DRAG = 32;
const ITEM = "item";
const ENABLED_ONLY = {includeEntity: true as const};

function sgrReport(code: number, column: number, row: number, final: string): string {
    return `\x1b[<${code};${column + SGR_FIRST_CELL};${row + SGR_FIRST_CELL}${final}`;
}

interface TerminalListWorld {
    readonly world: World;
    readonly list: Entity;
    readonly terminal: MemoryTerminal;
    readonly input: TerminalInput;
}

function terminalListWorld(rowHeight: number): TerminalListWorld {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS]);
    const entityManager = world.entityManager;
    const camera = entityManager.createEntity("camera", [new Camera()]);
    const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
    screenSize.x = SCREEN_WIDTH;
    screenSize.y = SCREEN_HEIGHT;
    const list = entityManager.createEntity("items", [
        Object.assign(new UiList(), {rowCount: ROW_COUNT, rowHeight}),
        Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: LIST_WIDTH, height: LIST_HEIGHT}),
        Object.assign(new UiDraggable(), {kind: ITEM}),
        Object.assign(new UiDropTarget(), {accepts: [ITEM]}),
    ]);
    const terminal = new MemoryTerminal();
    const input = new TerminalInput({terminal, platform: new MemoryPlatform(), sink: world.resources.getOrCreate(Input), keyReporting: "legacy"}).start();
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {world, list, terminal, input};
}

function rowTop(world: World, list: Entity, index: number): number {
    let top: number | undefined;
    new EntityQuery(world, [UiListRow, UiRect]).stream({read: {row: UiListRow, rect: UiRect}}, ENABLED_ONLY).forEach(({row, rect}) => {
        if (row.list === list && row.index === index) top = rect.y;
    });
    if (top === undefined) throw new Error(`no shown row holds index ${index}`);
    return top;
}

function droppedZones(world: World, terminal: MemoryTerminal, bytes: string): UiDropZone[] {
    terminal.feed(bytes);
    world.step();
    return world.resources.get(UiEvents).of("drop").map(drop => drop.zone);
}

function zoneOfDropOnCell(rowHeight: number, cellInTargetRow: number): UiDropZone[] {
    const {world, list, terminal, input} = terminalListWorld(rowHeight);
    try {
        const pressedRow = rowTop(world, list, PRESSED_ROW);
        const targetCell = rowTop(world, list, TARGET_ROW) + cellInTargetRow;
        droppedZones(world, terminal, sgrReport(SGR_LEFT_BUTTON, ROW_COLUMN, pressedRow, "M"));
        droppedZones(world, terminal, sgrReport(SGR_LEFT_DRAG, ROW_COLUMN, targetCell, "M"));
        return droppedZones(world, terminal, sgrReport(SGR_LEFT_BUTTON, ROW_COLUMN, targetCell, "m"));
    } finally {
        input.stop();
    }
}

describe("drop zones from a terminal that reports whole cells", () => {
    test("a drop on a one-cell row lands onto it, so it can reparent", () => {
        expect(zoneOfDropOnCell(ONE_CELL_ROWS, TOP_CELL)).toEqual(["onto"]);
    });

    test("on three-cell rows the top, middle and bottom cells drop before, onto and after", () => {
        expect([TOP_CELL, MIDDLE_CELL, BOTTOM_CELL].map(cell => zoneOfDropOnCell(THREE_CELL_ROWS, cell))).toEqual([["before"], ["onto"], ["after"]]);
    });
});

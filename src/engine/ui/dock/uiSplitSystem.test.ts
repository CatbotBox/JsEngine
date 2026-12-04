import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_HEIGHT, UI_DRAW_TEXT, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {TextColor} from "../../rendering/textColor";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {KEYBOARD_FOCUS, UiFocus} from "../input/uiFocus";
import {UiHost} from "../node/uiHost";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiSize} from "../node/uiSize";
import {UiSplit} from "./uiSplit";
import {UiSplitHandle} from "./uiSplitHandle";
import {UiSplitState} from "./uiSplitState";
import {UI_SPLIT_SYSTEMS} from "./uiSplitSystems";
import {DEFAULT_COLUMN_SPLITTER_GLYPH, DEFAULT_ROW_SPLITTER_GLYPH, UiSplitTheme} from "./uiSplitTheme";
import {UiText} from "../node/uiText";

const SCREEN_WIDTH = 61;
const SCREEN_HEIGHT = 11;
const SHORT_MS = 16;
const CELL_CENTRE = 0.5;
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const BAR_THICKNESS = 0.5;

interface DrawnText {
    readonly x: number;
    readonly y: number;
    readonly text: string;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function pointer(type: "pointerDown" | "pointerUp", x: number, y: number): InputEvent {
    return {type, button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

function moveTo(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, ...NO_MODIFIERS};
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function textsOf(list: UiDrawList): DrawnText[] {
    const texts: DrawnText[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_TEXT) continue;
        const start = list.glyphStarts[command];
        const glyphs = Array.from(list.glyphs.subarray(start, start + list.glyphCounts[command]));
        const base = command * UI_DRAW_FLOATS;
        texts.push({x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], text: String.fromCodePoint(...glyphs)});
    }
    return texts;
}

describe("UiSplit", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step(SHORT_MS);
    }

    function changes(...events: readonly InputEvent[]): string[] {
        frame(...events);
        return world.resources.get(UiEvents).of("change").map(event => entityManager.nameOf(event.target) ?? "");
    }

    function rectOf(entity: Entity): [number, number, number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x, rect.y, rect.width, rect.height];
    }

    function panel(name: string): Entity {
        return entityManager.createEntity(name, [Object.assign(new UiText(), {text: name}), new UiSize()]);
    }

    function split(name: string, axis: "row" | "column", children: readonly Entity[], sizes: number[], minimums: number[] = [], nested: readonly Component[] = []): Entity {
        const entity = entityManager.createEntity(name, [Object.assign(new UiSplit(), {axis, sizes, minimums}), new Children(...children), ...nested]);
        for (const child of children) entityManager.addComponent(child, new Parent(entity));
        return entity;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, UiDrawListSystem]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a row split lays its children side by side by share, in whole cells, with a one-cell splitter between them", () => {
        const left = panel("left"), right = panel("right");
        split("split", "row", [left, right], [0.25, 0.75]);
        frame();
        expect([rectOf(left), rectOf(right)]).toEqual([[0, 0, 15, SCREEN_HEIGHT], [16, 0, 45, SCREEN_HEIGHT]]);
    });

    test("a child is held at its minimum and the others share the rest; missing or bad sizes share evenly", () => {
        const left = panel("left"), right = panel("right");
        const entity = split("split", "row", [left, right], [0.1, 0.9], [20]);
        frame();
        expect([rectOf(left)[2], rectOf(right)[2]]).toEqual([20, 40]);
        component(entityManager, entity, UiSplit).sizes = [1, Number.NaN];
        frame();
        expect([rectOf(left)[2], rectOf(right)[2]]).toEqual([30, 30]);
    });

    test("nested splits settle in one frame: a column inside a row, each with whole-cell lengths", () => {
        const top = panel("top"), bottom = panel("bottom"), side = panel("side");
        const column = split("column", "column", [top, bottom], [0.5, 0.5], [], [new UiSize()]);
        split("row", "row", [column, side], [2, 1]);
        frame();
        expect([rectOf(column), rectOf(side)]).toEqual([[0, 0, 40, SCREEN_HEIGHT], [41, 0, 20, SCREEN_HEIGHT]]);
        expect([rectOf(top), rectOf(bottom)]).toEqual([[0, 0, 40, 5], [0, 6, 40, 5]]);
    });

    test("dragging a splitter moves the boundary between its two neighbours, keeps minimums and reports a change on the split", () => {
        const a = panel("a"), b = panel("b"), c = panel("c");
        const entity = split("split", "row", [a, b, c], [1, 1, 1], [0, 0, 8]);
        frame();
        expect([rectOf(a)[2], rectOf(b)[2], rectOf(c)[2]]).toEqual([20, 19, 20]);
        const x = rectOf(b)[0] + rectOf(b)[2] + CELL_CENTRE, y = CELL_CENTRE;
        expect(changes(moveTo(x, y), pointer("pointerDown", x, y))).toEqual([]);
        expect(component(entityManager, entity, UiSplitState).dragged).toBe(1);
        expect(changes(moveTo(x + 5, y))).toEqual(["split"]);
        expect([rectOf(a)[2], rectOf(b)[2], rectOf(c)[2]]).toEqual([20, 24, 15]);
        changes(moveTo(x + 30, y));
        expect([rectOf(a)[2], rectOf(b)[2], rectOf(c)[2]]).toEqual([20, 31, 8]);
        expect(changes(moveTo(x + 30, y))).toEqual([]);
        frame(pointer("pointerUp", x + 30, y));
        expect(component(entityManager, entity, UiSplitState).dragged).toBe(NO_ROW_INDEX);
        expect(component(entityManager, entity, UiSplit).sizes.reduce((sum, size) => sum + size, 0)).toBeCloseTo(1, 9);
    });

    test("a press inside a child is no splitter press, and the split declares a drag but no click", () => {
        const left = panel("left"), right = panel("right");
        const entity = split("split", "row", [left, right], [0.5, 0.5]);
        frame();
        frame(moveTo(3, 3), pointer("pointerDown", 3, 3));
        expect(component(entityManager, entity, UiSplitState).dragged).toBe(NO_ROW_INDEX);
        expect(changes(moveTo(10, 3))).toEqual([]);
        frame(pointer("pointerUp", 10, 3));
        const interactable = component(entityManager, entity, UiInteractable);
        expect([interactable.click, interactable.drag]).toEqual([false, true]);
    });

    test("splitters draw a line glyph down or across each gap, coloured while dragged, in the theme's glyphs", () => {
        const left = panel("left"), right = panel("right"), lower = panel("lower");
        const row = split("row", "row", [left, right], [0.5, 0.5], [], [new UiSize()]);
        split("column", "column", [row, lower], [0.5, 0.5]);
        frame();
        const drawn = textsOf(world.resources.get(UiDrawList));
        const verticals = drawn.filter(text => text.text === DEFAULT_ROW_SPLITTER_GLYPH);
        expect(verticals.map(text => [text.x, text.y])).toEqual([[30, 0], [30, 1], [30, 2], [30, 3], [30, 4]]);
        expect(drawn.find(text => text.text.startsWith(DEFAULT_COLUMN_SPLITTER_GLYPH))).toEqual({x: 0, y: 5, text: DEFAULT_COLUMN_SPLITTER_GLYPH.repeat(SCREEN_WIDTH)});
        world.resources.insert(Object.assign(new UiSplitTheme(), {rowGlyph: "|"}));
        frame();
        expect(textsOf(world.resources.get(UiDrawList)).filter(text => text.text === "|").length).toBe(5);
    });

    test("the bar look fills each gap in the splitter colour instead of drawing line glyphs, at any thickness", () => {
        world.resources.insert(Object.assign(new UiSplitTheme(), {look: "bar", thickness: BAR_THICKNESS, color: TextColor.BLUE}));
        const left = panel("left"), right = panel("right"), lower = panel("lower");
        const row = split("row", "row", [left, right], [0.5, 0.5], [], [new UiSize()]);
        split("column", "column", [row, lower], [0.5, 0.5]);
        frame();
        const list = world.resources.get(UiDrawList);
        const bars = Array.from({length: list.count}, (_, command) => command).filter(command => list.kinds[command] === UI_DRAW_FILL && list.colors[command] === (TextColor.BLUE as number));
        const leftRect = rectOf(left), rowRect = rectOf(row);
        expect(bars.map(command => Array.from(list.geometry.subarray(command * UI_DRAW_FLOATS, command * UI_DRAW_FLOATS + UI_DRAW_HEIGHT + 1)))).toEqual([
            [0, rowRect[3], SCREEN_WIDTH, BAR_THICKNESS],
            [leftRect[2], 0, BAR_THICKNESS, rowRect[3]],
        ]);
        expect(textsOf(list).some(text => text.text === DEFAULT_ROW_SPLITTER_GLYPH)).toBe(false);
    });

    test("hovering a gap asks the host for a column or row resize shape, a child gets the default shape again", () => {
        const host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
        const left = panel("left"), right = panel("right"), lower = panel("lower");
        const row = split("row", "row", [left, right], [0.5, 0.5], [], [new UiSize()]);
        split("column", "column", [row, lower], [0.5, 0.5]);
        frame();
        frame(moveTo(30 + CELL_CENTRE, 2));
        frame(moveTo(3, 2));
        frame(moveTo(3, 5 + CELL_CENTRE));
        frame(moveTo(3, 8));
        expect(host.pointerShapes).toEqual(["columnResize", "default", "rowResize", "default"]);
    });

    test("a drag that starts on a gap keeps the resize shape while the pointer leaves the gap, until the button is released", () => {
        const host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
        split("split", "row", [panel("left"), panel("right")], [0.5, 0.5], [40]);
        frame();
        const x = 40 + CELL_CENTRE;
        frame(moveTo(x, 2));
        frame(pointer("pointerDown", x, 2));
        frame(moveTo(x - 10, 2));
        expect(host.pointerShapes).toEqual(["columnResize"]);
        frame(pointer("pointerUp", x - 10, 2));
        expect(host.pointerShapes).toEqual(["columnResize", "default"]);
    });

    test("Tab reaches each gap; arrows along the axis resize it by a step, Shift by a larger step, Home and End to its neighbours' minimums", () => {
        const a = panel("a"), b = panel("b"), c = panel("c");
        const entity = split("split", "row", [a, b, c], [1, 1, 1], [0, 0, 8]);
        frame();
        frame();
        const widths = (): number[] => [rectOf(a)[2], rectOf(b)[2], rectOf(c)[2]];
        const handles = component(entityManager, entity, UiSplitState).handles;
        expect(handles.map(handle => component(entityManager, handle, UiSplitHandle).gap)).toEqual([0, 1]);
        expect(changes(...tap(Key.Tab))).toEqual([]);
        expect([world.resources.get(UiFocus).focused, component(entityManager, entity, UiSplitState).focusedGap]).toEqual([handles[0], 0]);
        expect(changes(...tap(Key.Right))).toEqual(["split"]);
        expect(widths()).toEqual([21, 18, 20]);
        changes(...tap(Key.Left, SHIFT));
        expect(widths()).toEqual([11, 28, 20]);
        expect(changes(...tap(Key.Up))).toEqual([]);
        frame(...tap(Key.Tab));
        expect(component(entityManager, entity, UiSplitState).focusedGap).toBe(1);
        expect(changes(...tap(Key.End))).toEqual(["split"]);
        expect(widths()).toEqual([11, 40, 8]);
        changes(...tap(Key.Home));
        expect(widths()).toEqual([11, 0, 48]);
        expect(changes(...tap(Key.Home))).toEqual([]);
    });

    test("pressing a gap focuses its handle without showing focus, so the keys resize the gap just dragged", () => {
        const left = panel("left"), right = panel("right");
        const entity = split("split", "row", [left, right], [0.5, 0.5]);
        frame();
        frame();
        const x = 30 + CELL_CENTRE;
        frame(moveTo(x, 2), pointer("pointerDown", x, 2));
        frame(pointer("pointerUp", x, 2));
        const state = component(entityManager, entity, UiSplitState);
        expect([world.resources.get(UiFocus).focused, state.focusedGap]).toEqual([state.handles[0], NO_ROW_INDEX]);
        expect(changes(...tap(Key.Left))).toEqual(["split"]);
        expect(rectOf(left)[2]).toBe(29);
    });

    test("a gap handle sits over its gap, out of flow, and handles follow the number of children", () => {
        const a = panel("a"), b = panel("b");
        const entity = split("split", "row", [a, b], [0.5, 0.5]);
        frame();
        frame();
        const [first] = component(entityManager, entity, UiSplitState).handles;
        expect(rectOf(first)).toEqual([30, 0, 1, SCREEN_HEIGHT]);
        const c = panel("c");
        entityManager.addComponent(c, new Parent(entity));
        frame();
        frame();
        frame();
        const handles = component(entityManager, entity, UiSplitState).handles;
        expect([handles.length, entityManager.exists(first)]).toEqual([2, false]);
        expect(handles.map(handle => rectOf(handle)[0])).toEqual([rectOf(a)[2], rectOf(a)[2] + 1 + rectOf(b)[2]]);
        expect(component(entityManager, entity, Children).children).toEqual([a, b, c, ...handles]);
    });

    test("handles of a destroyed split are swept", () => {
        const entity = split("split", "row", [panel("a"), panel("b")], [0.5, 0.5]);
        frame();
        frame();
        const [handle] = component(entityManager, entity, UiSplitState).handles;
        entityManager.destroyEntity(entity);
        frame();
        frame();
        expect(entityManager.exists(handle)).toBe(false);
    });

    test("gap handles exist and sit over their gaps in the frame the split is first laid out, and a new child's handles arrive in its frame", () => {
        const a = panel("a"), b = panel("b");
        const entity = split("split", "row", [a, b], [0.5, 0.5]);
        frame();
        const [first] = component(entityManager, entity, UiSplitState).handles;
        expect([entityManager.exists(first), rectOf(first), component(entityManager, entity, Children).children]).toEqual([true, [30, 0, 1, SCREEN_HEIGHT], [a, b, first]]);
        const c = panel("c");
        entityManager.addComponent(c, new Parent(entity));
        frame();
        const handles = component(entityManager, entity, UiSplitState).handles;
        expect([handles.length, entityManager.exists(first)]).toEqual([2, false]);
        expect(handles.map(handle => rectOf(handle)[0])).toEqual([rectOf(a)[2], rectOf(a)[2] + 1 + rectOf(b)[2]]);
        expect(component(entityManager, entity, Children).children).toEqual([a, b, c, ...handles]);
        frame(...tap(Key.Tab));
        expect(world.resources.get(UiFocus).focused).toBe(handles[0]);
    });

    test("a disabled split's gaps are no Tab stops, cannot hold focus, ignore keys and presses, and re-enabling brings it all back", () => {
        const a = panel("a"), b = panel("b"), c = panel("c");
        const entity = split("split", "row", [a, b, c], [1, 1, 1]);
        frame();
        const handles = component(entityManager, entity, UiSplitState).handles;
        const widths = (): number[] => [rectOf(a)[2], rectOf(b)[2], rectOf(c)[2]];
        const focus = world.resources.get(UiFocus);
        frame(...tap(Key.Tab));
        expect(focus.focused).toBe(handles[0]);
        component(entityManager, entity, UiInteractable).disabled = true;
        frame();
        expect([focus.focused, component(entityManager, entity, UiSplitState).focusedGap]).toEqual([NULL_ENTITY, NO_ROW_INDEX]);
        const before = widths();
        expect([changes(...tap(Key.Tab)), focus.focused]).toEqual([[], NULL_ENTITY]);
        focus.focus(handles[1], KEYBOARD_FOCUS);
        expect([changes(...tap(Key.Right)), focus.focused]).toEqual([[], NULL_ENTITY]);
        const x = rectOf(a)[2] + CELL_CENTRE;
        frame(moveTo(x, 2), pointer("pointerDown", x, 2));
        expect([component(entityManager, entity, UiSplitState).dragged, focus.focused, changes(moveTo(x + 5, 2))]).toEqual([NO_ROW_INDEX, NULL_ENTITY, []]);
        frame(pointer("pointerUp", x + 5, 2));
        expect(widths()).toEqual(before);
        component(entityManager, entity, UiInteractable).disabled = false;
        frame(...tap(Key.Tab));
        expect(focus.focused).toBe(handles[0]);
        expect(changes(...tap(Key.Right))).toEqual(["split"]);
        const movedX = rectOf(a)[2] + CELL_CENTRE;
        expect(changes(moveTo(movedX, 2), pointer("pointerDown", movedX, 2))).toEqual([]);
        expect(component(entityManager, entity, UiSplitState).dragged).toBe(0);
    });
});

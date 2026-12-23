import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, focusOn, stepWith, tapKey} from "../../testing/uiTestRig";
import {EaseCurve} from "../../animation/easeCurve";
import type {EaseCurveKey} from "../../animation/easeCurve";
import type {Entity, EntityManager, World} from "../../core";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import type {TextColor} from "../../rendering/textColor";
import {UiEvents} from "../input/uiEvents";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UI_LINE_FLOATS, UiLines} from "../lines/uiLines";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiSize} from "../node/uiSize";
import {curveGraphPoint, curveKeyPoint, curveValueRange, tangentHandlePoint, VALUE_RANGE_MARGIN_SHARE} from "./curveGraphGeometry";
import type {CurveGraphGeometry, CurveGraphPoint} from "./curveGraphGeometry";
import {UiCurveGraph} from "./uiCurveGraph";
import {UiCurveGraphState} from "./uiCurveGraphState";
import {UI_CURVE_GRAPH_SYSTEMS} from "./uiCurveGraphSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 30;
const GRAPH_COLUMNS = 42;
const GRAPH_ROWS = 21;
const MIDDLE = 1;
const CELL_CENTRE = 0.5;
const ONE_CELL_OF_TIME = 1 / (GRAPH_COLUMNS - 2);
const CLOSE_DIGITS = 6;
const SHIFT: Partial<Modifiers> = {shift: true};
const CTRL: Partial<Modifiers> = {ctrl: true};
const KEYS: readonly EaseCurveKey[] = [
    {time: 0, value: 0, inTangent: 1, outTangent: 1},
    {time: 0.5, value: 0.5, inTangent: 1, outTangent: 1},
    {time: 1, value: 1, inTangent: 1, outTangent: 1},
];

describe("UiCurveGraph", () => {
    let world: World;
    let entityManager: EntityManager;
    let graph: Entity;

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS, ...UI_CURVE_GRAPH_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        const size = Object.assign(new UiSize(), {widthMode: "fixed", width: GRAPH_COLUMNS, heightMode: "fixed", height: GRAPH_ROWS});
        graph = entityManager.createEntity("graph", [Object.assign(new UiCurveGraph(), {curve: new EaseCurve(KEYS)}), size]);
        world.step();
        world.step();
    });

    function frame(...events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return world.resources.get(UiEvents).events.filter(event => event.target === graph && (event.type === "change" || event.type === "submit")).map(event => event.type);
    }

    function keys(): readonly EaseCurveKey[] {
        return componentOf(entityManager, graph, UiCurveGraph).curve!.keys;
    }

    function selectedKey(): number {
        return componentOf(entityManager, graph, UiCurveGraphState).selectedKey;
    }

    function geometry(): CurveGraphGeometry {
        return {widthUnits: GRAPH_COLUMNS, heightUnits: GRAPH_ROWS, valueRange: curveValueRange(keys())};
    }

    function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", at: CurveGraphPoint): InputEvent {
        const place = {x: Math.floor(at.x), y: Math.floor(at.y), ...NO_MODIFIERS};
        return type === "pointerMove" ? {type, ...place} : {type, button: PointerButton.Left, ...place};
    }

    function press(at: CurveGraphPoint, modifiers: Partial<Modifiers> = NO_MODIFIERS): string[] {
        return frame(pointer("pointerMove", at), {type: "pointerDown", button: PointerButton.Left, x: Math.floor(at.x), y: Math.floor(at.y), ...NO_MODIFIERS, ...modifiers});
    }

    function linesOfColor(color: TextColor): number {
        const lines = componentOf(entityManager, graph, UiLines);
        return [...lines.colors.subarray(0, lines.count)].filter(drawn => drawn === (color as number)).length;
    }

    test("draws the curve and its keys inside its box, and redraws only when something changed", () => {
        const lines = componentOf(entityManager, graph, UiLines), shown = componentOf(entityManager, graph, UiCurveGraph);
        const points = [...lines.points.subarray(0, lines.count * UI_LINE_FLOATS)];
        expect([lines.count > 0, points.every((value, index) => value >= 0 && value <= (index % 2 === 0 ? GRAPH_COLUMNS : GRAPH_ROWS)), linesOfColor(shown.keyColor)]).toEqual([true, true, KEYS.length]);
        const drawnVersion = lines.version;
        world.step();
        expect(lines.version).toBe(drawnVersion);
        shown.curve = new EaseCurve([KEYS[0], KEYS[2]]);
        world.step();
        expect(linesOfColor(shown.keyColor)).toBe(2);
    });

    test("dragging a key moves it with a change per move and one submit at the end; a press alone only selects it", () => {
        const from = curveKeyPoint(geometry(), KEYS[MIDDLE]);
        expect([press(from), selectedKey()]).toEqual([[], MIDDLE]);
        expect(frame(pointer("pointerUp", from))).toEqual([]);
        press(from);
        expect(frame(pointer("pointerMove", {x: from.x + 4, y: from.y}))).toEqual(["change"]);
        expect(keys()[MIDDLE].time).toBeCloseTo(KEYS[MIDDLE].time + 4 * ONE_CELL_OF_TIME, CLOSE_DIGITS);
        expect(frame(pointer("pointerMove", {x: from.x + 4, y: 0}))).toEqual(["change"]);
        expect(frame(pointer("pointerUp", {x: from.x + 4, y: 0}))).toEqual(["submit"]);
        expect(keys()[MIDDLE].value).toBeGreaterThan(1);
    });

    test("the value range holds still during a drag and fits the curve again after it", () => {
        const from = curveKeyPoint(geometry(), KEYS[2]);
        press(from);
        frame(pointer("pointerMove", {x: from.x, y: 0}));
        const state = componentOf(entityManager, graph, UiCurveGraphState), held = state.draggedRangeOrNone;
        expect(held).toEqual({min: -VALUE_RANGE_MARGIN_SHARE, max: 1 + VALUE_RANGE_MARGIN_SHARE});
        frame(pointer("pointerUp", {x: from.x, y: 0}));
        expect([state.draggedRangeOrNone, curveValueRange(keys()).max > held!.max]).toEqual([undefined, true]);
    });

    test("the selected key's handles set both tangents, and when grabbed with Shift only their own side", () => {
        const key = curveKeyPoint(geometry(), KEYS[MIDDLE]);
        press(key);
        frame(pointer("pointerUp", key));
        const handle = tangentHandlePoint(geometry(), KEYS[MIDDLE], "out");
        press(handle);
        frame(pointer("pointerMove", {x: handle.x, y: key.y}));
        frame(pointer("pointerUp", {x: handle.x, y: key.y}));
        const flat = keys()[MIDDLE];
        expect([flat.inTangent === flat.outTangent, flat.outTangent < KEYS[MIDDLE].outTangent, flat.time]).toEqual([true, true, KEYS[MIDDLE].time]);
        const flatHandle = tangentHandlePoint(geometry(), flat, "out");
        press(flatHandle, SHIFT);
        frame(pointer("pointerMove", {x: flatHandle.x, y: 0}));
        expect([keys()[MIDDLE].inTangent, keys()[MIDDLE].outTangent > flat.outTangent]).toEqual([flat.inTangent, true]);
    });

    test("a double click on the empty graph adds a key there and selects it; on a key it does not", () => {
        const doubleClick = (at: CurveGraphPoint) => frame(pointer("pointerMove", at), pointer("pointerDown", at), pointer("pointerUp", at), pointer("pointerDown", at), pointer("pointerUp", at));
        expect(doubleClick(curveGraphPoint(geometry(), 0.25, 1))).toEqual(["change", "submit"]);
        expect([keys().length, selectedKey()]).toEqual([KEYS.length + 1, 1]);
        expect(Math.abs(keys()[1].time - 0.25) <= CELL_CENTRE * ONE_CELL_OF_TIME + Number.EPSILON).toBe(true);
        expect([doubleClick(curveKeyPoint(geometry(), KEYS[MIDDLE])), keys().length]).toEqual([[], KEYS.length + 1]);
    });

    test("the keyboard selects, moves, tilts, adds and removes keys, each edit with one change and one submit", () => {
        focusOn(world, graph);
        const keyed = (key: Key, modifiers: Partial<Modifiers> = NO_MODIFIERS) => frame(...tapKey(key, {...NO_MODIFIERS, ...modifiers}));
        expect([keyed(Key.Right), keyed(Key.Right), selectedKey()]).toEqual([[], [], MIDDLE]);
        expect([keyed(Key.Right, SHIFT), keyed(Key.Up, SHIFT), keyed(Key.Down, CTRL)]).toEqual([["change", "submit"], ["change", "submit"], ["change", "submit"]]);
        expect(keys()[MIDDLE]).toEqual({time: 0.51, value: 0.51, inTangent: 0.75, outTangent: 0.75});
        expect([keyed(Key.Insert), keys().length, selectedKey(), keys()[2].time]).toEqual([["change", "submit"], KEYS.length + 1, 2, 0.755]);
        expect([keyed(Key.Delete), keys().length, selectedKey()]).toEqual([["change", "submit"], KEYS.length, 2]);
        expect([keyed(Key.Home), selectedKey(), keyed(Key.End), selectedKey()]).toEqual([[], 0, [], 2]);
    });

    test("a disabled graph keeps its curve, draws no handles and takes neither pointer nor keys", () => {
        press(curveKeyPoint(geometry(), KEYS[MIDDLE]));
        const shown = componentOf(entityManager, graph, UiCurveGraph);
        world.step();
        expect(linesOfColor(shown.handleColor) > 0).toBe(true);
        componentOf(entityManager, graph, UiInteractable).disabled = true;
        world.step();
        expect([linesOfColor(shown.handleColor), linesOfColor(shown.curveColor)]).toEqual([0, 0]);
        expect([frame(pointer("pointerMove", {x: 1, y: 1})), frame(...tapKey(Key.Delete)), keys()]).toEqual([[], [], KEYS.map(key => ({...key}))]);
    });
});

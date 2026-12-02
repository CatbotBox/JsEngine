import {describe, expect, test} from "../../engine/testing/harness";
import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {CURVE_KEY_POINTS_HOOK, CURVE_KEY_POINTS_SEPARATOR, CURVE_PRESET_HOOK} from "../project/editorUiHooks";
import {
    curveGraphGeometry,
    curvePointPx,
    curvePreset,
    EASE_IN_PRESET_NAME,
    keyPointPx,
    LINEAR_PRESET_NAME,
    tangentHandlePointPx,
} from "../model/curveEditing";
import type {CurveGraphPoint} from "../model/curveEditing";
import {CANVAS_HEIGHT_PX, CANVAS_PIXEL_RATIO, CANVAS_WIDTH_PX, dispatch, elementOfClass, elementWith, fakeDocument} from "./curveEditorTestHarness";
import type {FakeElement, FakeEvent} from "./curveEditorTestHarness";
import {ADD_KEY_LABEL, CurveGraph, DELETE_KEY_LABEL, EDIT_TANGENT_LABEL, MOVE_KEY_LABEL} from "./curveGraph";

const POINTER_ID = 3;
const OTHER_POINTER_ID = 4;
const DRAG_DOWN_PX = 30;
const DRAG_UP_PX = 20;
const TINY_MOVE_PX = 1;
const CLOSE_DIGITS = 6;
const EDITABLE = true;
const READ_ONLY = false;
const SHIFT_HELD = true;
const NO_SHIFT = false;
const NOT_FOCUSABLE = -1;
const PRESETS_CLASS = "curve-presets";

interface Edit {
    readonly kind: "dragged" | "dragEnded" | "replaced";
    readonly keys: readonly EaseCurveKey[];
    readonly gestureOrLabel: string;
}

function presetKeys(name: string): readonly EaseCurveKey[] {
    return curvePreset(name)!.keys;
}

function below(point: CurveGraphPoint, px: number): CurveGraphPoint {
    return {xPx: point.xPx, yPx: point.yPx + px};
}

class GraphFixture {
    public readonly edits: Edit[] = [];
    public readonly graph: CurveGraph;
    public readonly canvas: FakeElement;
    public readonly elements: FakeElement[];

    public constructor(keys: readonly EaseCurveKey[], editable: boolean = EDITABLE) {
        const {document, elements} = fakeDocument();
        this.elements = elements;
        this.graph = new CurveGraph(document, {
            dragged: (dragged, gesture) => this.edits.push({kind: "dragged", keys: dragged, gestureOrLabel: gesture}),
            dragEnded: (ended, _gesture, label) => this.edits.push({kind: "dragEnded", keys: ended, gestureOrLabel: label}),
            replaced: (replaced, label) => this.edits.push({kind: "replaced", keys: replaced, gestureOrLabel: label}),
        }, "Test curve");
        this.canvas = elements.find(element => element.tagName === "canvas")!;
        this.graph.show(keys, editable);
    }

    public pointAt(keys: readonly EaseCurveKey[], index: number): CurveGraphPoint {
        return keyPointPx(curveGraphGeometry(keys, CANVAS_WIDTH_PX, CANVAS_HEIGHT_PX), keys[index]);
    }

    public pointer(type: string, point: CurveGraphPoint, shiftKey = NO_SHIFT, pointerId = POINTER_ID): FakeEvent {
        return dispatch(this.canvas, type, {pointerId, clientX: point.xPx, clientY: point.yPx, shiftKey});
    }

    public press(point: CurveGraphPoint): void {
        this.pointer("pointerdown", point);
        this.pointer("pointerup", point);
    }

    public key(key: string): FakeEvent {
        return dispatch(this.canvas, "keydown", {key});
    }

    public clickPreset(name: string): void {
        dispatch(elementWith(this.elements, CURVE_PRESET_HOOK, name)!, "click");
    }
}

describe("curve graph widget", () => {
    test("showing a curve paints the canvas at the window's pixel ratio and publishes the key points", () => {
        const fixture = new GraphFixture(presetKeys(LINEAR_PRESET_NAME));
        expect([fixture.canvas.width, fixture.canvas.height]).toEqual([CANVAS_WIDTH_PX * CANVAS_PIXEL_RATIO, CANVAS_HEIGHT_PX * CANVAS_PIXEL_RATIO]);
        expect(fixture.canvas.attributes.get(CURVE_KEY_POINTS_HOOK)?.split(CURVE_KEY_POINTS_SEPARATOR).length).toBe(2);
        expect(fixture.canvas.tabIndex).toBe(0);
    });

    test("dragging the last key down previews every move under one gesture and ends once at pointer-up", () => {
        const linear = presetKeys(LINEAR_PRESET_NAME);
        const fixture = new GraphFixture(linear);
        const start = fixture.pointAt(linear, 1);
        const down = fixture.pointer("pointerdown", start);
        expect(down.prevented).toBe(true);
        expect([fixture.canvas.captured.has(POINTER_ID), fixture.canvas.focused]).toEqual([true, 1]);
        fixture.pointer("pointermove", below(start, DRAG_DOWN_PX / 2), NO_SHIFT, OTHER_POINTER_ID);
        fixture.pointer("pointermove", below(start, DRAG_DOWN_PX / 2));
        fixture.pointer("pointermove", below(start, DRAG_DOWN_PX));
        fixture.pointer("pointerup", below(start, DRAG_DOWN_PX));
        expect(fixture.edits.map(edit => edit.kind)).toEqual(["dragged", "dragged", "dragEnded"]);
        expect(fixture.edits[0].gestureOrLabel).toBe(fixture.edits[1].gestureOrLabel);
        const ended = fixture.edits[2];
        expect(ended.gestureOrLabel).toBe(MOVE_KEY_LABEL);
        expect(ended.keys[1].time).toBe(1);
        expect(ended.keys[1].value).toBeLessThan(1);
        expect(ended.keys[0]).toBe(linear[0]);
        expect(fixture.canvas.captured.has(POINTER_ID)).toBe(false);
    });

    test("a press on a key without moving selects it and edits nothing, then its out handle sets both tangents, or one with Shift", () => {
        const easeIn = presetKeys(EASE_IN_PRESET_NAME);
        const fixture = new GraphFixture(easeIn);
        const first = fixture.pointAt(easeIn, 0);
        fixture.pointer("pointerdown", first);
        fixture.pointer("pointermove", {xPx: first.xPx + TINY_MOVE_PX, yPx: first.yPx});
        fixture.pointer("pointerup", first);
        expect(fixture.edits).toEqual([]);
        const handle = tangentHandlePointPx(curveGraphGeometry(easeIn, CANVAS_WIDTH_PX, CANVAS_HEIGHT_PX), easeIn[0], "out");
        fixture.pointer("pointerdown", handle);
        fixture.pointer("pointermove", {xPx: handle.xPx, yPx: handle.yPx - DRAG_UP_PX});
        fixture.pointer("pointerup", {xPx: handle.xPx, yPx: handle.yPx - DRAG_UP_PX});
        const linked = fixture.edits[fixture.edits.length - 1];
        expect(linked.gestureOrLabel).toBe(EDIT_TANGENT_LABEL);
        expect(linked.keys[0].outTangent).toBeGreaterThan(0);
        expect(linked.keys[0].inTangent).toBe(linked.keys[0].outTangent);
        fixture.graph.show(linked.keys, EDITABLE);
        const moved = tangentHandlePointPx(curveGraphGeometry(linked.keys, CANVAS_WIDTH_PX, CANVAS_HEIGHT_PX), linked.keys[0], "out");
        fixture.pointer("pointerdown", moved);
        fixture.pointer("pointermove", below(moved, DRAG_UP_PX), SHIFT_HELD);
        fixture.pointer("pointerup", below(moved, DRAG_UP_PX), SHIFT_HELD);
        const single = fixture.edits[fixture.edits.length - 1].keys[0];
        expect(single.inTangent).toBe(linked.keys[0].inTangent);
        expect(single.outTangent).toBeLessThan(linked.keys[0].outTangent);
    });

    test("double-clicking empty space adds a key on the curve and selects it, double-clicking a key adds nothing", () => {
        const easeIn = presetKeys(EASE_IN_PRESET_NAME);
        const fixture = new GraphFixture(easeIn);
        fixture.pointer("dblclick", fixture.pointAt(easeIn, 1));
        expect(fixture.edits).toEqual([]);
        fixture.pointer("dblclick", curvePointPx(curveGraphGeometry(easeIn, CANVAS_WIDTH_PX, CANVAS_HEIGHT_PX), 0.5, 0.9));
        expect(fixture.edits.length).toBe(1);
        const added = fixture.edits[0];
        expect([added.kind, added.gestureOrLabel, added.keys.length]).toEqual(["replaced", ADD_KEY_LABEL, 3]);
        expect(added.keys[1].time).toBeCloseTo(0.5, CLOSE_DIGITS);
        expect(added.keys[1].value).toBeCloseTo(0.25, CLOSE_DIGITS);
        expect(fixture.key("Delete").prevented).toBe(true);
        expect(fixture.edits[1].keys).toEqual(easeIn);
    });

    test("Delete and Backspace remove the selected key but never the last one, and do nothing without a selection", () => {
        const linear = presetKeys(LINEAR_PRESET_NAME);
        const fixture = new GraphFixture(linear);
        expect(fixture.key("Delete").prevented).toBe(false);
        fixture.press(fixture.pointAt(linear, 0));
        expect(fixture.key("Backspace").prevented).toBe(true);
        expect(fixture.edits.map(edit => [edit.gestureOrLabel, edit.keys])).toEqual([[DELETE_KEY_LABEL, [linear[1]]]]);
        const remaining = [linear[1]];
        fixture.graph.show(remaining, EDITABLE);
        fixture.press(fixture.pointAt(remaining, 0));
        expect(fixture.key("Delete").prevented).toBe(true);
        expect(fixture.edits.length).toBe(1);
    });

    test("a preset replaces the keys in one edit unless the curve already is that preset", () => {
        const fixture = new GraphFixture(presetKeys(LINEAR_PRESET_NAME));
        fixture.clickPreset(LINEAR_PRESET_NAME);
        expect(fixture.edits).toEqual([]);
        fixture.clickPreset(EASE_IN_PRESET_NAME);
        expect(fixture.edits).toEqual([{kind: "replaced", keys: presetKeys(EASE_IN_PRESET_NAME), gestureOrLabel: `Apply ${EASE_IN_PRESET_NAME} Curve`}]);
    });

    test("a read-only curve hides the presets, takes no focus and ignores presses", () => {
        const linear = presetKeys(LINEAR_PRESET_NAME);
        const fixture = new GraphFixture(linear, READ_ONLY);
        expect([elementOfClass(fixture.elements, PRESETS_CLASS)?.hidden, fixture.canvas.tabIndex]).toEqual([true, NOT_FOCUSABLE]);
        const start = fixture.pointAt(linear, 1);
        const down = fixture.pointer("pointerdown", start);
        fixture.pointer("pointermove", below(start, DRAG_DOWN_PX));
        fixture.pointer("pointerup", below(start, DRAG_DOWN_PX));
        fixture.pointer("dblclick", below(start, DRAG_DOWN_PX));
        fixture.clickPreset(EASE_IN_PRESET_NAME);
        expect([down.prevented, fixture.edits.length, fixture.canvas.captured.size]).toEqual([false, 0, 0]);
    });

    test("new keys shown during a drag wait until the drag ends, and a lost capture ends the drag", () => {
        const linear = presetKeys(LINEAR_PRESET_NAME);
        const fixture = new GraphFixture(linear);
        const start = fixture.pointAt(linear, 1);
        fixture.pointer("pointerdown", start);
        fixture.pointer("pointermove", below(start, DRAG_DOWN_PX));
        fixture.graph.show(presetKeys(EASE_IN_PRESET_NAME), EDITABLE);
        fixture.pointer("pointermove", below(start, DRAG_DOWN_PX + DRAG_DOWN_PX));
        expect(fixture.edits[fixture.edits.length - 1].keys[0]).toBe(linear[0]);
        dispatch(fixture.canvas, "lostpointercapture", {pointerId: POINTER_ID});
        expect(fixture.edits[fixture.edits.length - 1].kind).toBe("dragEnded");
        expect(fixture.graph.dragging).toBe(false);
    });
});

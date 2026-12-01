import {describe, expect, test} from "../../engine/testing/harness";
import {EaseCurve} from "../../engine/animation/easeCurve";
import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION, parseEaseCurveFile} from "../../engine/animation/easeCurveFile";
import {
    CURVE_GRAPH_PADDING_PX,
    CURVE_PICK_RADIUS_PX,
    CURVE_PRESETS,
    curveFileKeys,
    curveFileTextWithKeys,
    curveGraphGeometry,
    curvePointPx,
    curvePreset,
    curveSampleCount,
    curveSamplePointsPx,
    curveSlopeAt,
    curveValueRange,
    EASE_IN_OUT_PRESET_NAME,
    EASE_IN_PRESET_NAME,
    EASE_OUT_PRESET_NAME,
    hitTestCurveGraph,
    inlineCurveValue,
    keyPointFractionsText,
    keyPointPx,
    LINEAR_PRESET_NAME,
    LINKED_TANGENTS,
    MAX_TANGENT_SLOPE,
    MIN_CURVE_SAMPLES,
    MIN_KEY_TIME_GAP,
    readCurveFieldValue,
    sameCurveKeys,
    SINGLE_TANGENT,
    TANGENT_HANDLE_LENGTH_PX,
    tangentHandlePointPx,
    tangentSidesOf,
    timeToXPx,
    VALUE_RANGE_MARGIN_FRACTION,
    valueToYPx,
    withKeyAdded,
    withKeyMoved,
    withoutKey,
    withTangentFromHandle,
    xPxToTime,
    yPxToValue,
} from "./curveEditing";
import type {CurveGraphGeometry, CurveGraphPoint} from "./curveEditing";
import {CURVE_KEY_POINT_AXIS_SEPARATOR, CURVE_KEY_POINTS_SEPARATOR} from "../project/editorUiHooks";
import {LINEAR_CURVE_VALUE} from "./tweenCurveCompanions";

const WIDTH_PX = 220;
const HEIGHT_PX = 120;
const CLOSE_DIGITS = 6;
const LOOSE_DIGITS = 4;
const SAMPLE_COUNT = 20;
const PRESET_SAMPLE_TIMES = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
const NEAR_PX = 3;
const FAR_PX = CURVE_PICK_RADIUS_PX + 1;

function presetKeys(name: string): readonly EaseCurveKey[] {
    const preset = curvePreset(name);
    if (preset === undefined) throw new Error(`no preset ${name}`);
    return preset.keys;
}

const LINEAR = presetKeys(LINEAR_PRESET_NAME);
const THREE_KEYS: readonly EaseCurveKey[] = [
    {time: 0, value: 0, inTangent: 0, outTangent: 1},
    {time: 0.4, value: 0.7, inTangent: 0.5, outTangent: 0.5},
    {time: 1, value: 1, inTangent: 1, outTangent: 1},
];

function geometryOf(keys: readonly EaseCurveKey[]): CurveGraphGeometry {
    return curveGraphGeometry(keys, WIDTH_PX, HEIGHT_PX);
}

function offset(point: CurveGraphPoint, dxPx: number, dyPx: number): CurveGraphPoint {
    return {xPx: point.xPx + dxPx, yPx: point.yPx + dyPx};
}

function evaluateAll(keys: readonly EaseCurveKey[], times: readonly number[]): number[] {
    const curve = new EaseCurve(keys);
    return times.map(time => curve.evaluate(time));
}

describe("curve graph geometry", () => {
    test("the value range always holds 0 and 1, padded by a margin of its span", () => {
        const flat: EaseCurveKey[] = [{time: 0, value: 0.5, inTangent: 0, outTangent: 0}];
        const margin = VALUE_RANGE_MARGIN_FRACTION;
        expect(curveValueRange(flat)).toEqual({min: -margin, max: 1 + margin});
        expect(curveValueRange(LINEAR)).toEqual({min: -margin, max: 1 + margin});
    });

    test("the value range grows to keys outside 0-1 and to overshoot between keys", () => {
        const high: EaseCurveKey[] = [{time: 0, value: 0, inTangent: 0, outTangent: 0}, {time: 1, value: 2, inTangent: 0, outTangent: 0}];
        const range = curveValueRange(high);
        expect(range.min).toBeCloseTo(-2 * VALUE_RANGE_MARGIN_FRACTION, CLOSE_DIGITS);
        expect(range.max).toBeCloseTo(2 + 2 * VALUE_RANGE_MARGIN_FRACTION, CLOSE_DIGITS);
        const overshoot: EaseCurveKey[] = [{time: 0, value: 0, inTangent: 0, outTangent: 0}, {time: 1, value: 1, inTangent: -3, outTangent: -3}];
        const peak = Math.max(...evaluateAll(overshoot, Array.from({length: 101}, (_, index) => index / 100)));
        expect(peak).toBeGreaterThan(1);
        expect(curveValueRange(overshoot).max).toBeGreaterThan(peak);
    });

    test("time runs 0-1 left to right inside the padding, values grow upwards, and pixels map back exactly", () => {
        const geometry = geometryOf(LINEAR);
        expect(timeToXPx(geometry, 0)).toBe(CURVE_GRAPH_PADDING_PX);
        expect(timeToXPx(geometry, 1)).toBe(WIDTH_PX - CURVE_GRAPH_PADDING_PX);
        expect(valueToYPx(geometry, geometry.valueRange.max)).toBe(CURVE_GRAPH_PADDING_PX);
        expect(valueToYPx(geometry, geometry.valueRange.min)).toBeCloseTo(HEIGHT_PX - CURVE_GRAPH_PADDING_PX, CLOSE_DIGITS);
        expect(valueToYPx(geometry, 1)).toBeLessThan(valueToYPx(geometry, 0));
        for (const [time, value] of [[0.3, 0.2], [0.75, -0.05], [1, 1]]) {
            const point = curvePointPx(geometry, time, value);
            expect(xPxToTime(geometry, point.xPx)).toBeCloseTo(time, CLOSE_DIGITS);
            expect(yPxToValue(geometry, point.yPx)).toBeCloseTo(value, CLOSE_DIGITS);
        }
    });

    test("a canvas smaller than its padding still maps finitely", () => {
        const geometry = curveGraphGeometry(LINEAR, 4, 4);
        expect(Number.isFinite(xPxToTime(geometry, 2))).toBe(true);
        expect(Number.isFinite(yPxToValue(geometry, 2))).toBe(true);
    });

    test("key points are reported as fractions of the canvas for the smoke hook", () => {
        const geometry = curveGraphGeometry(LINEAR, 200, 100);
        const [first, last] = keyPointFractionsText(geometry, LINEAR).split(CURVE_KEY_POINTS_SEPARATOR).map(pair => pair.split(CURVE_KEY_POINT_AXIS_SEPARATOR).map(Number));
        expect(first[0]).toBeCloseTo(CURVE_GRAPH_PADDING_PX / 200, LOOSE_DIGITS);
        expect(last[0]).toBeCloseTo(1 - CURVE_GRAPH_PADDING_PX / 200, LOOSE_DIGITS);
        expect(last[1]).toBeLessThan(first[1]);
    });
});

describe("curve graph hit testing", () => {
    test("a point within the pick radius of a key hits it, a farther one hits nothing", () => {
        const geometry = geometryOf(THREE_KEYS);
        const middle = keyPointPx(geometry, THREE_KEYS[1]);
        expect(hitTestCurveGraph(geometry, THREE_KEYS, undefined, offset(middle, NEAR_PX, -NEAR_PX))).toEqual({kind: "key", index: 1});
        expect(hitTestCurveGraph(geometry, THREE_KEYS, undefined, offset(middle, FAR_PX, 0))).toBeUndefined();
    });

    test("the nearest of two keys inside the radius wins", () => {
        const close: EaseCurveKey[] = [{time: 0, value: 0, inTangent: 1, outTangent: 1}, {time: 0.02, value: 0.02, inTangent: 1, outTangent: 1}, {time: 1, value: 1, inTangent: 1, outTangent: 1}];
        const geometry = geometryOf(close);
        const second = keyPointPx(geometry, close[1]);
        expect(hitTestCurveGraph(geometry, close, undefined, offset(second, 1, 0))).toEqual({kind: "key", index: 1});
    });

    test("only the selected key shows tangent handles, the first key has no in handle and the last no out handle", () => {
        expect(tangentSidesOf(3, 0)).toEqual(["out"]);
        expect(tangentSidesOf(3, 1)).toEqual(["in", "out"]);
        expect(tangentSidesOf(3, 2)).toEqual(["in"]);
        expect(tangentSidesOf(1, 0)).toEqual([]);
        const geometry = geometryOf(THREE_KEYS);
        const outHandle = tangentHandlePointPx(geometry, THREE_KEYS[1], "out");
        expect(hitTestCurveGraph(geometry, THREE_KEYS, 1, outHandle)).toEqual({kind: "tangent", index: 1, side: "out"});
        expect(hitTestCurveGraph(geometry, THREE_KEYS, undefined, outHandle)).toBeUndefined();
        const inHandle = tangentHandlePointPx(geometry, THREE_KEYS[1], "in");
        expect(hitTestCurveGraph(geometry, THREE_KEYS, 1, offset(inHandle, -NEAR_PX, 0))).toEqual({kind: "tangent", index: 1, side: "in"});
        const firstIn = offset(keyPointPx(geometry, THREE_KEYS[0]), -TANGENT_HANDLE_LENGTH_PX, 0);
        expect(hitTestCurveGraph(geometry, THREE_KEYS, 0, firstIn)).toBeUndefined();
    });

    test("tangent handles sit a fixed distance from their key along the tangent, out to the right and in to the left", () => {
        const geometry = geometryOf(THREE_KEYS);
        const key = THREE_KEYS[1];
        const origin = keyPointPx(geometry, key);
        const outHandle = tangentHandlePointPx(geometry, key, "out");
        const inHandle = tangentHandlePointPx(geometry, key, "in");
        expect(Math.hypot(outHandle.xPx - origin.xPx, outHandle.yPx - origin.yPx)).toBeCloseTo(TANGENT_HANDLE_LENGTH_PX, CLOSE_DIGITS);
        expect(outHandle.xPx).toBeGreaterThan(origin.xPx);
        expect(outHandle.yPx).toBeLessThan(origin.yPx);
        expect(inHandle.xPx).toBeLessThan(origin.xPx);
        expect(inHandle.yPx).toBeGreaterThan(origin.yPx);
        const flatHandle = tangentHandlePointPx(geometry, presetKeys(EASE_IN_OUT_PRESET_NAME)[0], "out");
        expect(flatHandle.yPx).toBeCloseTo(valueToYPx(geometry, 0), CLOSE_DIGITS);
    });
});

describe("curve key edits", () => {
    test("moving a middle key keeps its time strictly between its neighbours and leaves its value free", () => {
        const before = THREE_KEYS.map(key => ({...key}));
        const late = withKeyMoved(THREE_KEYS, 1, 5, 2.5);
        expect([late[1].time, late[1].value]).toEqual([1 - MIN_KEY_TIME_GAP, 2.5]);
        const early = withKeyMoved(THREE_KEYS, 1, -5, -1);
        expect([early[1].time, early[1].value]).toEqual([MIN_KEY_TIME_GAP, -1]);
        const inside = withKeyMoved(THREE_KEYS, 1, 0.6, 0.3);
        expect(inside[1]).toEqual({time: 0.6, value: 0.3, inTangent: 0.5, outTangent: 0.5});
        expect(inside[0]).toBe(THREE_KEYS[0]);
        expect(THREE_KEYS).toEqual(before);
        expect(new EaseCurve(late).keys.length).toBe(THREE_KEYS.length);
    });

    test("the first and last keys move in time within 0-1 and short of their neighbour", () => {
        expect(withKeyMoved(THREE_KEYS, 0, -0.5, 0)[0].time).toBe(0);
        expect(withKeyMoved(THREE_KEYS, 0, 0.9, 0)[0].time).toBe(0.4 - MIN_KEY_TIME_GAP);
        expect(withKeyMoved(THREE_KEYS, 2, 1.5, 1)[2].time).toBe(1);
        expect(withKeyMoved(THREE_KEYS, 2, 0.1, 1)[2].time).toBe(0.4 + MIN_KEY_TIME_GAP);
        const single: EaseCurveKey[] = [{time: 0.5, value: 0.5, inTangent: 0, outTangent: 0}];
        expect(withKeyMoved(single, 0, 3, 0.2)[0]).toEqual({time: 1, value: 0.2, inTangent: 0, outTangent: 0});
    });

    test("a move to a non-finite place keeps the key where it was, and an unknown index changes nothing", () => {
        expect(withKeyMoved(THREE_KEYS, 1, Number.NaN, Number.POSITIVE_INFINITY)[1]).toEqual(THREE_KEYS[1]);
        expect(withKeyMoved(THREE_KEYS, 7, 0.5, 0.5)).toEqual([...THREE_KEYS]);
    });

    test("dragging a handle sets the slope from the key to the handle, on both sides unless only one is asked for", () => {
        const geometry = geometryOf(THREE_KEYS);
        const key = THREE_KEYS[1];
        const outPoint = curvePointPx(geometry, key.time + 0.25, key.value + 0.5);
        const linked = withTangentFromHandle(geometry, THREE_KEYS, 1, "out", outPoint, LINKED_TANGENTS);
        expect(linked[1].outTangent).toBeCloseTo(2, CLOSE_DIGITS);
        expect(linked[1].inTangent).toBeCloseTo(2, CLOSE_DIGITS);
        const single = withTangentFromHandle(geometry, THREE_KEYS, 1, "out", outPoint, SINGLE_TANGENT);
        expect([single[1].inTangent, single[1].time, single[1].value]).toEqual([key.inTangent, key.time, key.value]);
        expect(single[1].outTangent).toBeCloseTo(2, CLOSE_DIGITS);
        const inPoint = curvePointPx(geometry, key.time - 0.2, key.value + 0.2);
        const inSide = withTangentFromHandle(geometry, THREE_KEYS, 1, "in", inPoint, SINGLE_TANGENT);
        expect(inSide[1].inTangent).toBeCloseTo(-1, CLOSE_DIGITS);
        expect(inSide[1].outTangent).toBe(key.outTangent);
    });

    test("a handle dragged across its key or straight up gives the steepest allowed slope, never an infinite one", () => {
        const geometry = geometryOf(THREE_KEYS);
        const key = THREE_KEYS[1];
        const above = curvePointPx(geometry, key.time, key.value + 1);
        expect(withTangentFromHandle(geometry, THREE_KEYS, 1, "out", above, LINKED_TANGENTS)[1].outTangent).toBe(MAX_TANGENT_SLOPE);
        const crossedBelow = curvePointPx(geometry, key.time - 0.1, key.value - 1);
        expect(withTangentFromHandle(geometry, THREE_KEYS, 1, "out", crossedBelow, LINKED_TANGENTS)[1].outTangent).toBe(-MAX_TANGENT_SLOPE);
    });

    test("an added key takes the curve's value and slope there, keeps the shape and lands in time order", () => {
        const easeIn = presetKeys(EASE_IN_PRESET_NAME);
        const added = withKeyAdded(easeIn, 0.5);
        expect(added?.index).toBe(1);
        const key = added!.keys[1];
        expect(key.time).toBe(0.5);
        expect(key.value).toBeCloseTo(0.25, CLOSE_DIGITS);
        expect(key.inTangent).toBeCloseTo(1, CLOSE_DIGITS);
        expect(key.outTangent).toBe(key.inTangent);
        const times = Array.from({length: SAMPLE_COUNT + 1}, (_, index) => index / SAMPLE_COUNT);
        const shapeBefore = evaluateAll(easeIn, times), shapeAfter = evaluateAll(added!.keys, times);
        shapeAfter.forEach((value, index) => expect(value).toBeCloseTo(shapeBefore[index], LOOSE_DIGITS));
        expect(withKeyAdded(THREE_KEYS, 0.9)?.index).toBe(2);
        expect(easeIn.length).toBe(2);
    });

    test("no key is added on top of another key, and times outside 0-1 are clamped first", () => {
        expect(withKeyAdded(THREE_KEYS, 0.4 + MIN_KEY_TIME_GAP / 2)).toBeUndefined();
        expect(withKeyAdded(THREE_KEYS, 1.5)).toBeUndefined();
        expect(withKeyAdded(THREE_KEYS, -2)).toBeUndefined();
        expect(withKeyAdded(THREE_KEYS, Number.NaN)).toBeUndefined();
        const late: EaseCurveKey[] = [{time: 0.2, value: 0.3, inTangent: 1, outTangent: 1}, {time: 1, value: 1, inTangent: 1, outTangent: 1}];
        const before = withKeyAdded(late, -1);
        expect(before?.index).toBe(0);
        expect(before?.keys[0]).toEqual({time: 0, value: 0.3, inTangent: 0, outTangent: 0});
    });

    test("deleting removes the key but always keeps one", () => {
        expect(withoutKey(THREE_KEYS, 1)).toEqual([THREE_KEYS[0], THREE_KEYS[2]]);
        expect(withoutKey([THREE_KEYS[0]], 0)).toBeUndefined();
        expect(withoutKey(THREE_KEYS, 3)).toBeUndefined();
        expect(withoutKey(THREE_KEYS, -1)).toBeUndefined();
        expect(THREE_KEYS.length).toBe(3);
    });

    test("the local slope is clamped like a dragged tangent", () => {
        const step: EaseCurveKey[] = [{time: 0, value: 0, inTangent: 0, outTangent: 0}, {time: 0.0005, value: 1, inTangent: 0, outTangent: 0}];
        expect(curveSlopeAt(new EaseCurve(step), 0.00025)).toBe(MAX_TANGENT_SLOPE);
        expect(curveSlopeAt(new EaseCurve(LINEAR), 0.5)).toBeCloseTo(1, CLOSE_DIGITS);
    });

    test("key lists compare by every number", () => {
        expect(sameCurveKeys(LINEAR, LINEAR.map(key => ({...key})))).toBe(true);
        expect(sameCurveKeys(LINEAR, withKeyMoved(LINEAR, 1, 1, 0.9))).toBe(false);
        expect(sameCurveKeys(LINEAR, THREE_KEYS)).toBe(false);
    });
});

describe("curve presets", () => {
    test("every preset runs from 0 at the start to 1 at the end", () => {
        expect(CURVE_PRESETS.map(preset => preset.name)).toEqual([LINEAR_PRESET_NAME, EASE_IN_PRESET_NAME, EASE_OUT_PRESET_NAME, EASE_IN_OUT_PRESET_NAME]);
        for (const preset of CURVE_PRESETS) expect(evaluateAll(preset.keys, [0, 1])).toEqual([0, 1]);
    });

    test("the presets match linear, quadratic in, quadratic out and smoothstep in-out", () => {
        const shapes: readonly [string, (t: number) => number][] = [
            [LINEAR_PRESET_NAME, t => t],
            [EASE_IN_PRESET_NAME, t => t * t],
            [EASE_OUT_PRESET_NAME, t => 1 - (1 - t) * (1 - t)],
            [EASE_IN_OUT_PRESET_NAME, t => t * t * (3 - 2 * t)],
        ];
        for (const [name, shape] of shapes) {
            evaluateAll(presetKeys(name), PRESET_SAMPLE_TIMES).forEach((value, index) => expect(value).toBeCloseTo(shape(PRESET_SAMPLE_TIMES[index]), CLOSE_DIGITS));
        }
        const inOut = new EaseCurve(presetKeys(EASE_IN_OUT_PRESET_NAME));
        expect(inOut.evaluate(0.3) + inOut.evaluate(0.7)).toBeCloseTo(1, CLOSE_DIGITS);
    });

    test("the Linear preset is the default curve a new Curve ease gets", () => {
        expect(inlineCurveValue(LINEAR)).toEqual(LINEAR_CURVE_VALUE);
    });
});

describe("curve sampling", () => {
    test("samples run from the left edge of the plot to the right one along the evaluated curve", () => {
        const keys = presetKeys(EASE_IN_PRESET_NAME);
        const geometry = geometryOf(keys);
        const points = curveSamplePointsPx(geometry, keys, SAMPLE_COUNT);
        expect(points.length).toBe(SAMPLE_COUNT + 1);
        expect(points[0]).toEqual(curvePointPx(geometry, 0, 0));
        expect(points[SAMPLE_COUNT].xPx).toBe(WIDTH_PX - CURVE_GRAPH_PADDING_PX);
        expect(points[SAMPLE_COUNT / 2].yPx).toBeCloseTo(valueToYPx(geometry, 0.25), CLOSE_DIGITS);
    });

    test("the sample count follows the plot width with a floor", () => {
        expect(curveSampleCount(curveGraphGeometry(LINEAR, 20, 20))).toBe(MIN_CURVE_SAMPLES);
        expect(curveSampleCount(curveGraphGeometry(LINEAR, 420, 20))).toBeGreaterThan(MIN_CURVE_SAMPLES);
    });
});

describe("curve field values", () => {
    test("an empty field, a file reference and inline keys read as such", () => {
        expect(readCurveFieldValue(null)).toEqual({kind: "empty"});
        expect(readCurveFieldValue({path: "curves/hop.curve.json"})).toEqual({kind: "file", path: "curves/hop.curve.json"});
        expect(readCurveFieldValue(inlineCurveValue(THREE_KEYS))).toEqual({kind: "inline", keys: THREE_KEYS});
    });

    test("broken inline keys and other values read as invalid with the reason", () => {
        const backwards = readCurveFieldValue({keys: [{time: 0.5, value: 0, inTangent: 0, outTangent: 0}, {time: 0.2, value: 1, inTangent: 0, outTangent: 0}]});
        expect(backwards.kind).toBe("invalid");
        expect(backwards.kind === "invalid" && backwards.problem.includes("keys[1].time")).toBe(true);
        expect(readCurveFieldValue({keys: []}).kind).toBe("invalid");
        expect(readCurveFieldValue("Linear").kind).toBe("invalid");
    });
});

describe("curve file text", () => {
    const fileText = (keys: readonly EaseCurveKey[]): string => JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys}, null, 2) + "\n";

    test("new keys replace the file's keys, keeping its other members, indentation, line ends and final newline", () => {
        const original = JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, note: "hop", keys: LINEAR}, null, "\t").split("\n").join("\r\n") + "\r\n";
        const edited = curveFileTextWithKeys(original, THREE_KEYS);
        expect(edited.endsWith("}\r\n")).toBe(true);
        expect(edited.includes("\r\n\t\"note\": \"hop\"")).toBe(true);
        expect(edited.split("\r\n").every(line => !line.includes("\n"))).toBe(true);
        expect(parseEaseCurveFile(edited).keys).toEqual(THREE_KEYS);
        expect(curveFileKeys(edited)).toEqual(THREE_KEYS);
    });

    test("a canonical file stays canonical", () => {
        expect(curveFileTextWithKeys(fileText(LINEAR), THREE_KEYS)).toBe(fileText(THREE_KEYS));
    });

    test("a file that is not an ease curve is not rewritten", () => {
        expect(() => curveFileTextWithKeys(JSON.stringify({format: "other", version: 1, keys: LINEAR}), THREE_KEYS, "curves/x.curve.json")).toThrow("format");
        expect(() => curveFileKeys("{", "curves/x.curve.json")).toThrow("not valid JSON");
    });
});

import type {Entity, World} from "../../core";
import {EaseCurve} from "../../animation/easeCurve";
import type {EaseCurveKey} from "../../animation/easeCurve";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {HALF} from "../../math/units";
import {steppedNumber} from "../fields/uiNumberValue";
import type {UiNumberLimits} from "../fields/uiNumberValue";
import {UiEvents} from "../input/uiEvents";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {acceptsUiInput} from "../input/uiInputTarget";
import {curveValueRange} from "./curveGraphGeometry";
import {CURVE_END_TIME, CURVE_START_TIME, MAX_TANGENT_SLOPE, withKeyAdded, withKeyMoved, withoutKey, withTangent} from "./curveKeys";
import {UiCurveGraph} from "./uiCurveGraph";
import {NO_SELECTED_KEY, UiCurveGraphState} from "./uiCurveGraphState";

export const TIME_KEY_STEP = 0.01;
export const SLOPE_KEY_STEP = 0.25;
export const VALUE_KEY_STEPS_PER_DECADE = 100;

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;
const STEP_UP = 1;
const STEP_DOWN = -1;
const DECADE = 10;
const FIRST_KEY = 0;
const KEEPS_DECIMALS = true;
const TIME_LIMITS: UiNumberLimits = {min: CURVE_START_TIME, max: CURVE_END_TIME, step: TIME_KEY_STEP, decimals: 0, exact: KEEPS_DECIMALS};
const SLOPE_LIMITS: UiNumberLimits = {min: -MAX_TANGENT_SLOPE, max: MAX_TANGENT_SLOPE, step: SLOPE_KEY_STEP, decimals: 0, exact: KEEPS_DECIMALS};

interface KeyedCurve {
    readonly keys: readonly EaseCurveKey[];
    readonly selectedKey: number;
}

function valueLimitsOf(keys: readonly EaseCurveKey[]): UiNumberLimits {
    const {min, max} = curveValueRange(keys);
    return {min: -Infinity, max: Infinity, step: DECADE ** Math.floor(Math.log10(max - min)) / VALUE_KEY_STEPS_PER_DECADE, decimals: 0, exact: KEEPS_DECIMALS};
}

function neighbourOf(shown: KeyedCurve, direction: number): KeyedCurve {
    const last = shown.keys.length - 1;
    if (shown.keys[shown.selectedKey] === undefined) return {...shown, selectedKey: direction > 0 ? FIRST_KEY : last};
    return {...shown, selectedKey: Math.min(last, Math.max(FIRST_KEY, shown.selectedKey + direction))};
}

function withKeyAfterSelected({keys, selectedKey}: KeyedCurve): KeyedCurve | undefined {
    const from = Math.max(FIRST_KEY, selectedKey);
    const next = keys[from + 1]?.time ?? CURVE_END_TIME;
    const previous = keys[from].time === CURVE_END_TIME ? keys[from - 1]?.time ?? CURVE_START_TIME : keys[from].time;
    const added = withKeyAdded(keys, (previous + next) * HALF);
    return added === undefined ? undefined : {keys: added.keys, selectedKey: added.index};
}

function withoutSelected({keys, selectedKey}: KeyedCurve): KeyedCurve | undefined {
    const remaining = withoutKey(keys, selectedKey);
    return remaining === undefined ? undefined : {keys: remaining, selectedKey: Math.min(selectedKey, remaining.length - 1)};
}

function withTimeStepped(shown: KeyedCurve, steps: number): KeyedCurve {
    const key = shown.keys[shown.selectedKey];
    return key === undefined ? shown : {...shown, keys: withKeyMoved(shown.keys, shown.selectedKey, steppedNumber(key.time, steps, TIME_LIMITS), key.value)};
}

function withValueStepped(shown: KeyedCurve, steps: number): KeyedCurve {
    const key = shown.keys[shown.selectedKey];
    return key === undefined ? shown : {...shown, keys: withKeyMoved(shown.keys, shown.selectedKey, key.time, steppedNumber(key.value, steps, valueLimitsOf(shown.keys)))};
}

function withSlopeStepped(shown: KeyedCurve, steps: number): KeyedCurve {
    const key = shown.keys[shown.selectedKey];
    if (key === undefined) return shown;
    const side = shown.selectedKey === FIRST_KEY ? "out" : "in";
    return {...shown, keys: withTangent(shown.keys, shown.selectedKey, side, steppedNumber(side === "out" ? key.outTangent : key.inTangent, steps, SLOPE_LIMITS), "linked")};
}

function keyedCurve(shown: KeyedCurve, event: KeyDownEvent): KeyedCurve | undefined {
    switch (event.key) {
        case Key.Left:
        case Key.Right: {
            const direction = event.key === Key.Right ? STEP_UP : STEP_DOWN;
            if (event.ctrl) return undefined;
            return event.shift ? withTimeStepped(shown, direction) : neighbourOf(shown, direction);
        }
        case Key.Up:
        case Key.Down: {
            const direction = event.key === Key.Up ? STEP_UP : STEP_DOWN;
            return event.ctrl ? withSlopeStepped(shown, direction) : event.shift ? withValueStepped(shown, direction) : undefined;
        }
        case Key.Home:
            return {...shown, selectedKey: FIRST_KEY};
        case Key.End:
            return {...shown, selectedKey: shown.keys.length - 1};
        case Key.Insert:
            return withKeyAfterSelected(shown) ?? shown;
        case Key.Delete:
        case Key.Backspace:
            return withoutSelected(shown) ?? shown;
        default:
            return undefined;
    }
}

export class UiCurveGraphKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.alt || event.meta) return NOT_CONSUMED;
        const entityManager = this._world.entityManager;
        if (!acceptsUiInput(entityManager, focused)) return NOT_CONSUMED;
        const graph = entityManager.getComponent<UiCurveGraph>(focused, UiCurveGraph), state = entityManager.getComponent<UiCurveGraphState>(focused, UiCurveGraphState);
        const curve = graph?.curve;
        if (graph === undefined || state === undefined || curve === undefined) return NOT_CONSUMED;
        const shown: KeyedCurve = {keys: curve.keys, selectedKey: state.selectedKey};
        const next = state.draggedRangeOrNone === undefined ? keyedCurve(shown, event) : shown;
        if (next === undefined) return NOT_CONSUMED;
        state.selectedKey = next.keys[next.selectedKey] === undefined ? NO_SELECTED_KEY : next.selectedKey;
        if (next.keys !== curve.keys) {
            graph.curve = new EaseCurve(next.keys);
            const events = this._world.resources.getOrCreate(UiEvents);
            events.emit("change", focused, focused, NO_POSITION, NO_POSITION);
            events.emit("submit", focused, focused, NO_POSITION, NO_POSITION);
        }
        return CONSUMED;
    }
}

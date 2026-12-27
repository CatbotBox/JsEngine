import {HALF} from "../../math/units";
import {AXIS_X} from "./flexAxis";
import type {Axis} from "./flexAxis";

export interface FlexScreenInsets {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

const NO_INSET_UNITS = 0;
const SCREEN_START_UNITS = 0;
const START_ANCHOR = 0;
const END_ANCHOR = 1;
const WHOLE_INSET = 1;

export const NO_SCREEN_INSETS: FlexScreenInsets = {left: NO_INSET_UNITS, top: NO_INSET_UNITS, right: NO_INSET_UNITS, bottom: NO_INSET_UNITS};

export const FLEX_REACHES_NO_SCREEN_EDGES = 0;
export const FLEX_REACHES_LEFT_SCREEN_EDGE = 1;
export const FLEX_REACHES_RIGHT_SCREEN_EDGE = 2;
export const FLEX_REACHES_TOP_SCREEN_EDGE = 4;
export const FLEX_REACHES_BOTTOM_SCREEN_EDGE = 8;

export function startScreenEdgeOn(axis: Axis): number {
    return axis === AXIS_X ? FLEX_REACHES_LEFT_SCREEN_EDGE : FLEX_REACHES_TOP_SCREEN_EDGE;
}

export function endScreenEdgeOn(axis: Axis): number {
    return axis === AXIS_X ? FLEX_REACHES_RIGHT_SCREEN_EDGE : FLEX_REACHES_BOTTOM_SCREEN_EDGE;
}

export function screenEdgesOn(axis: Axis): number {
    return startScreenEdgeOn(axis) | endScreenEdgeOn(axis);
}

export function insetStartOn(insets: FlexScreenInsets, axis: Axis): number {
    return axis === AXIS_X ? insets.left : insets.top;
}

export function insetEndOn(insets: FlexScreenInsets, axis: Axis): number {
    return axis === AXIS_X ? insets.right : insets.bottom;
}

export function isInsetOn(insets: FlexScreenInsets, axis: Axis): boolean {
    return insetStartOn(insets, axis) > NO_INSET_UNITS || insetEndOn(insets, axis) > NO_INSET_UNITS;
}

function anchoredInsetShift(anchor: number, insetStart: number, insetEnd: number): number {
    return anchor <= HALF ? insetStart * (WHOLE_INSET - anchor / HALF) : -insetEnd * (anchor / HALF - WHOLE_INSET);
}

export function anchoredStartBetweenInsets(anchor: number, displacement: number, extent: number, screenExtent: number, insetStart: number, insetEnd: number): number {
    const start = anchor * (screenExtent - extent) + displacement;
    if (anchor <= START_ANCHOR) return start + insetStart;
    if (anchor >= END_ANCHOR) return start - insetEnd;
    const shifted = start + anchoredInsetShift(anchor, insetStart, insetEnd);
    const safeEnd = screenExtent - insetEnd;
    const underStartInset = insetStart > NO_INSET_UNITS && shifted < insetStart && shifted + extent > SCREEN_START_UNITS;
    const underEndInset = insetEnd > NO_INSET_UNITS && shifted + extent > safeEnd && shifted < screenExtent;
    return underStartInset || underEndInset ? Math.max(insetStart, Math.min(shifted, safeEnd - extent)) : shifted;
}

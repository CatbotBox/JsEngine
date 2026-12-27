import {FLEX_REACHES_NO_SCREEN_EDGES, FLEX_REACHES_SCREEN_EDGES_X, FLEX_REACHES_SCREEN_EDGES_Y} from "../layout/flexScreenInsets";
import type {UiBox} from "./uiBox";

const NO_BORDER = "none";
const SQUARE_CORNER_UNITS = 0;

export function filledScreenEdges(reachedEdges: number, boxOrNone: Readonly<UiBox> | undefined): number {
    if (boxOrNone === undefined || (boxOrNone.border === NO_BORDER && boxOrNone.cornerRadius === SQUARE_CORNER_UNITS)) return reachedEdges;
    return FLEX_REACHES_NO_SCREEN_EDGES;
}

export function fillsAcrossX(filledEdges: number): boolean {
    return (filledEdges & FLEX_REACHES_SCREEN_EDGES_X) !== FLEX_REACHES_NO_SCREEN_EDGES;
}

export function fillsAcrossY(filledEdges: number): boolean {
    return (filledEdges & FLEX_REACHES_SCREEN_EDGES_Y) !== FLEX_REACHES_NO_SCREEN_EDGES;
}

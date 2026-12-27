import type {Axis} from "../layout/flexAxis";
import type {FlexLayout} from "../layout/flexLayout";
import {endScreenEdgeOn, FLEX_REACHES_NO_SCREEN_EDGES, startScreenEdgeOn} from "../layout/flexScreenInsets";
import type {UiBox} from "./uiBox";
import {NO_PARENT_INDEX} from "./uiTreeIndex";
import type {UiTreeIndex} from "./uiTreeIndex";

const NO_BORDER = "none";
const SQUARE_CORNER_UNITS = 0;

export function filledScreenEdges(reachedEdges: number, boxOrNone: Readonly<UiBox> | undefined): number {
    if (boxOrNone === undefined || (boxOrNone.border === NO_BORDER && boxOrNone.cornerRadius === SQUARE_CORNER_UNITS)) return reachedEdges;
    return FLEX_REACHES_NO_SCREEN_EDGES;
}

export function pressedScreenEdges(index: UiTreeIndex, node: number, boxOrNone: Readonly<UiBox> | undefined): number {
    return index.parentIndex[node] === NO_PARENT_INDEX ? filledScreenEdges(index.reachedScreenEdges[node], boxOrNone) : FLEX_REACHES_NO_SCREEN_EDGES;
}

export function filledStartOn(axis: Axis, filledEdges: number, start: number, clipStart: number): number {
    return (filledEdges & startScreenEdgeOn(axis)) === FLEX_REACHES_NO_SCREEN_EDGES ? start : clipStart;
}

export function filledExtentOn(axis: Axis, filledEdges: number, start: number, extent: number, clipStart: number, clipEnd: number): number {
    const filledStart = filledStartOn(axis, filledEdges, start, clipStart);
    if ((filledEdges & endScreenEdgeOn(axis)) !== FLEX_REACHES_NO_SCREEN_EDGES) return clipEnd - filledStart;
    return filledStart === start ? extent : start + extent - filledStart;
}

export function reachScreenEdges(index: UiTreeIndex, layout: FlexLayout, root: number, edgesOfRoot: number): void {
    if (edgesOfRoot === FLEX_REACHES_NO_SCREEN_EDGES && index.reachedScreenEdges[root] === FLEX_REACHES_NO_SCREEN_EDGES) return;
    index.reachScreenEdges(root, edgesOfRoot);
    for (let node = root + 1; node < index.subtreeEnd[root]; node++) {
        index.reachScreenEdges(node, layout.touchedScreenEdges(root, node, index.scales[node] / index.scales[root], edgesOfRoot));
    }
}

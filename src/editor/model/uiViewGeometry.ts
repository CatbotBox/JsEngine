import type {Entity} from "../../engine/core";
import {HALF} from "../../engine/math/units";
import type {EditorUiBox, EditorUiDirection, EditorUiLayout, EditorUiNode} from "../editorProtocol";
import {EMPTY_UI_BOX} from "./uiViewNodes";
import type {ScreenPoint} from "./viewProjection";

export type UiResizeEdge = "start" | "end" | "none";

export interface UiResizeHandle {
    readonly horizontal: UiResizeEdge;
    readonly vertical: UiResizeEdge;
    readonly center: ScreenPoint;
}

export interface UiSiblingGap {
    readonly box: EditorUiBox;
    readonly direction: EditorUiDirection;
}

const START: UiResizeEdge = "start";
const END: UiResizeEdge = "end";
const NONE: UiResizeEdge = "none";
const HANDLE_EDGES: readonly (readonly [UiResizeEdge, UiResizeEdge])[] = [
    [START, START], [NONE, START], [END, START],
    [START, NONE], [END, NONE],
    [START, END], [NONE, END], [END, END],
];

function box(x: number, y: number, width: number, height: number): EditorUiBox {
    return width > 0 && height > 0 ? {x, y, width, height} : EMPTY_UI_BOX;
}

export function isEmptyUiBox(candidate: EditorUiBox): boolean {
    return candidate.width <= 0 || candidate.height <= 0;
}

export function contentBoxOf(rect: EditorUiBox, layout: EditorUiLayout): EditorUiBox {
    return box(rect.x + layout.paddingLeft, rect.y + layout.paddingTop, rect.width - layout.paddingLeft - layout.paddingRight, rect.height - layout.paddingTop - layout.paddingBottom);
}

export function paddingBandsOf(rect: EditorUiBox, layout: EditorUiLayout): EditorUiBox[] {
    const innerTop = rect.y + layout.paddingTop, innerHeight = rect.height - layout.paddingTop - layout.paddingBottom;
    const bands = [
        box(rect.x, rect.y, rect.width, layout.paddingTop),
        box(rect.x, rect.y + rect.height - layout.paddingBottom, rect.width, layout.paddingBottom),
        box(rect.x, innerTop, layout.paddingLeft, innerHeight),
        box(rect.x + rect.width - layout.paddingRight, innerTop, layout.paddingRight, innerHeight),
    ];
    return bands.filter(band => !isEmptyUiBox(band));
}

export function flowChildrenOf(nodes: readonly EditorUiNode[], parent: Entity): EditorUiNode[] {
    return nodes.filter(node => node.parent === parent && node.placement === "flow");
}

export function gapBandsOf(parent: EditorUiNode, flowChildren: readonly EditorUiNode[]): UiSiblingGap[] {
    const layout = parent.layout;
    if (layout === undefined || flowChildren.length < 2) return [];
    const content = contentBoxOf(parent.rect, layout);
    const gaps: UiSiblingGap[] = [];
    for (let index = 1; index < flowChildren.length; index++) {
        const before = flowChildren[index - 1].rect, after = flowChildren[index].rect;
        const gap = layout.direction === "row"
            ? box(before.x + before.width, content.y, after.x - before.x - before.width, content.height)
            : box(content.x, before.y + before.height, content.width, after.y - before.y - before.height);
        if (!isEmptyUiBox(gap)) gaps.push({box: gap, direction: layout.direction});
    }
    return gaps;
}

function edgeCoordinate(start: number, extent: number, edge: UiResizeEdge): number {
    if (edge === START) return start;
    if (edge === END) return start + extent;
    return start + extent * HALF;
}

export function resizeHandlesOf(rect: EditorUiBox): UiResizeHandle[] {
    return HANDLE_EDGES.map(([horizontal, vertical]) => ({horizontal, vertical, center: {x: edgeCoordinate(rect.x, rect.width, horizontal), y: edgeCoordinate(rect.y, rect.height, vertical)}}));
}

export function resizeHandleAt(handles: readonly UiResizeHandle[], point: ScreenPoint, reach: number): UiResizeHandle | undefined {
    let nearest: UiResizeHandle | undefined;
    let nearestDistance = Infinity;
    for (const handle of handles) {
        const distance = Math.max(Math.abs(handle.center.x - point.x), Math.abs(handle.center.y - point.y));
        if (distance <= reach && distance < nearestDistance) {
            nearest = handle;
            nearestDistance = distance;
        }
    }
    return nearest;
}

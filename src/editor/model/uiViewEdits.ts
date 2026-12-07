import type {Entity} from "../../engine/core";
import {HALF} from "../../engine/math/units";
import type {EditorUiBox, EditorUiDirection, EditorUiNode, EditorUiOffset} from "../editorProtocol";
import type {UiResizeEdge} from "./uiViewGeometry";
import type {ScreenPoint, ScreenSegment} from "./viewProjection";

export const MIN_RESIZED_UNITS = 1;

export interface UiExtent {
    readonly width: number;
    readonly height: number;
}

export interface UiResizeStart {
    readonly horizontal: UiResizeEdge;
    readonly vertical: UiResizeEdge;
    readonly size: UiExtent;
    readonly offset: EditorUiOffset | undefined;
    readonly rootScale: number;
}

export interface UiResized {
    readonly size: UiExtent;
    readonly offset: EditorUiOffset | undefined;
}

export interface UiReorderTarget {
    readonly before: Entity | null;
    readonly index: number;
    readonly indicator: ScreenSegment;
}

const END: UiResizeEdge = "end";
const NONE: UiResizeEdge = "none";
const WHOLE = 1;

function wholeUnits(value: number): number {
    return Math.round(value);
}

function resizedExtent(start: number, deltaUnits: number, edge: UiResizeEdge): number {
    if (edge === NONE) return start;
    const grown = edge === END ? start + deltaUnits : start - deltaUnits;
    return Math.max(MIN_RESIZED_UNITS, wholeUnits(grown));
}

function shiftedDisplacement(start: number, growth: number, edge: UiResizeEdge, anchor: number): number {
    if (edge === NONE || growth === 0) return start;
    return edge === END ? start + anchor * growth : start - growth * (WHOLE - anchor);
}

export function laidOutExtentOf(node: EditorUiNode): UiExtent {
    return {width: node.rect.width / node.rootScale, height: node.rect.height / node.rootScale};
}

export function resizedNode(start: UiResizeStart, deltaScreen: ScreenPoint): UiResized {
    const width = resizedExtent(start.size.width, deltaScreen.x / start.rootScale, start.horizontal);
    const height = resizedExtent(start.size.height, deltaScreen.y / start.rootScale, start.vertical);
    const offset = start.offset;
    if (offset === undefined) return {size: {width, height}, offset};
    return {
        size: {width, height},
        offset: {
            ...offset,
            x: shiftedDisplacement(offset.x, width - start.size.width, start.horizontal, offset.anchorX),
            y: shiftedDisplacement(offset.y, height - start.size.height, start.vertical, offset.anchorY),
        },
    };
}

export function movedOffset(start: EditorUiOffset, deltaScreen: ScreenPoint, rootScale: number): EditorUiOffset {
    return {...start, x: start.x + wholeUnits(deltaScreen.x / rootScale), y: start.y + wholeUnits(deltaScreen.y / rootScale)};
}

function mainStart(box: EditorUiBox, direction: EditorUiDirection): number {
    return direction === "row" ? box.x : box.y;
}

function mainEnd(box: EditorUiBox, direction: EditorUiDirection): number {
    return direction === "row" ? box.x + box.width : box.y + box.height;
}

function mainCenter(box: EditorUiBox, direction: EditorUiDirection): number {
    return (mainStart(box, direction) + mainEnd(box, direction)) * HALF;
}

function crossLine(at: number, cross: EditorUiBox, direction: EditorUiDirection): ScreenSegment {
    return direction === "row"
        ? {from: {x: at, y: cross.y}, to: {x: at, y: cross.y + cross.height}}
        : {from: {x: cross.x, y: at}, to: {x: cross.x + cross.width, y: at}};
}

export function reorderTargetAt(flowSiblings: readonly EditorUiNode[], dragged: Entity, direction: EditorUiDirection, content: EditorUiBox, point: ScreenPoint): UiReorderTarget {
    const others = flowSiblings.filter(node => node.entity !== dragged);
    const along = direction === "row" ? point.x : point.y;
    let index = 0;
    while (index < others.length && mainCenter(others[index].rect, direction) < along) index++;
    const previous = others[index - 1], next = others[index];
    let at: number;
    if (previous !== undefined && next !== undefined) at = (mainEnd(previous.rect, direction) + mainStart(next.rect, direction)) * HALF;
    else if (next !== undefined) at = mainStart(next.rect, direction);
    else if (previous !== undefined) at = mainEnd(previous.rect, direction);
    else at = mainStart(content, direction);
    return {before: next?.entity ?? null, index, indicator: crossLine(at, content, direction)};
}

export function reorderMoves(flowSiblings: readonly EditorUiNode[], dragged: Entity, target: UiReorderTarget): boolean {
    const order = flowSiblings.map(node => node.entity);
    const from = order.indexOf(dragged);
    return from >= 0 && from !== target.index;
}

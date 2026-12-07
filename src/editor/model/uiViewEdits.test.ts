import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorUiBox, EditorUiNode, EditorUiOffset} from "../editorProtocol";
import {MIN_RESIZED_UNITS, movedOffset, reorderMoves, reorderTargetAt, resizedNode} from "./uiViewEdits";
import type {UiResizeStart} from "./uiViewEdits";

const PARENT = 10 as Entity;
const FIRST = 1 as Entity;
const SECOND = 2 as Entity;
const THIRD = 3 as Entity;
const UNSCALED = 1;
const DOUBLED = 2;
const LEFT_ANCHORED: EditorUiOffset = {x: 5, y: 3, anchorX: 0, anchorY: 0};
const RIGHT_ANCHORED: EditorUiOffset = {x: -2, y: 3, anchorX: 1, anchorY: 0};
const CENTRED: EditorUiOffset = {x: 0, y: 0, anchorX: 0.5, anchorY: 0.5};

function box(x: number, y: number, width: number, height: number): EditorUiBox {
    return {x, y, width, height};
}

function flowNode(entity: Entity, rect: EditorUiBox): EditorUiNode {
    return {entity, parent: PARENT, rect, visible: rect, rootScale: UNSCALED, placement: "flow"};
}

const ROW = [flowNode(FIRST, box(1, 1, 4, 2)), flowNode(SECOND, box(6, 1, 4, 2)), flowNode(THIRD, box(11, 1, 4, 2))];
const ROW_CONTENT = box(1, 1, 20, 2);
const COLUMN = [flowNode(FIRST, box(1, 1, 8, 2)), flowNode(SECOND, box(1, 4, 8, 2))];
const COLUMN_CONTENT = box(1, 1, 8, 10);

function resizeStart(horizontal: UiResizeStart["horizontal"], vertical: UiResizeStart["vertical"], offset?: EditorUiOffset, rootScale: number = UNSCALED): UiResizeStart {
    return {horizontal, vertical, size: {width: 4, height: 2}, offset, rootScale};
}

describe("UI view reordering", () => {
    test("the drop index counts the other siblings whose centre lies before the pointer along the parent's direction", () => {
        const own = reorderTargetAt(ROW, FIRST, "row", ROW_CONTENT, {x: 3, y: 2});
        expect([own.index, own.before, reorderMoves(ROW, FIRST, own)]).toEqual([0, SECOND, false]);
        const between = reorderTargetAt(ROW, FIRST, "row", ROW_CONTENT, {x: 9, y: 2});
        expect([between.index, between.before, reorderMoves(ROW, FIRST, between)]).toEqual([1, THIRD, true]);
        expect(between.indicator).toEqual({from: {x: 10.5, y: 1}, to: {x: 10.5, y: 3}});
        const last = reorderTargetAt(ROW, FIRST, "row", ROW_CONTENT, {x: 30, y: 2});
        expect([last.index, last.before, last.indicator.from.x]).toEqual([2, null, 15]);
        const first = reorderTargetAt(ROW, THIRD, "row", ROW_CONTENT, {x: 0, y: 2});
        expect([first.index, first.before, first.indicator.from.x, reorderMoves(ROW, THIRD, first)]).toEqual([0, FIRST, 1, true]);
    });

    test("a column reorders along y and draws its indicator across the content box", () => {
        const below = reorderTargetAt(COLUMN, FIRST, "column", COLUMN_CONTENT, {x: 0, y: 9});
        expect([below.index, below.before, below.indicator]).toEqual([1, null, {from: {x: 1, y: 6}, to: {x: 9, y: 6}}]);
        const alone = reorderTargetAt([COLUMN[0]], FIRST, "column", COLUMN_CONTENT, {x: 0, y: 9});
        expect([alone.index, alone.before, alone.indicator.from.y, reorderMoves([COLUMN[0]], FIRST, alone)]).toEqual([0, null, 1, false]);
    });
});

describe("UI view resizing and moving", () => {
    test("an edge handle changes one axis by whole UI units, a corner both, never below the minimum", () => {
        expect(resizedNode(resizeStart("end", "none"), {x: 2.4, y: 9}).size).toEqual({width: 6, height: 2});
        expect(resizedNode(resizeStart("end", "end"), {x: 1, y: -0.6}).size).toEqual({width: 5, height: 1});
        expect(resizedNode(resizeStart("start", "none"), {x: 10, y: 0}).size).toEqual({width: MIN_RESIZED_UNITS, height: 2});
        expect(resizedNode(resizeStart("none", "start"), {x: 0, y: -3}).size).toEqual({width: 4, height: 5});
        expect(resizedNode(resizeStart("end", "none", undefined, DOUBLED), {x: 3, y: 0}).size.width).toBe(6);
    });

    test("a free node keeps its opposite edge in place for any anchor while a start edge is dragged", () => {
        expect(resizedNode(resizeStart("start", "none", LEFT_ANCHORED), {x: -2, y: 0}).offset).toEqual({...LEFT_ANCHORED, x: 3});
        expect(resizedNode(resizeStart("end", "none", LEFT_ANCHORED), {x: 2, y: 0}).offset).toEqual(LEFT_ANCHORED);
        expect(resizedNode(resizeStart("end", "none", RIGHT_ANCHORED), {x: 2, y: 0}).offset).toEqual({...RIGHT_ANCHORED, x: 0});
        expect(resizedNode(resizeStart("start", "start", CENTRED), {x: -2, y: -2}).offset).toEqual({...CENTRED, x: -1, y: -1});
        expect(resizedNode(resizeStart("end", "none"), {x: 2, y: 0}).offset).toBeUndefined();
    });

    test("a move adds the pointer's travel in whole UI units of the node's root scale", () => {
        expect(movedOffset(LEFT_ANCHORED, {x: 3.4, y: -1.6}, UNSCALED)).toEqual({...LEFT_ANCHORED, x: 8, y: 1});
        expect(movedOffset(LEFT_ANCHORED, {x: 3.4, y: -1.6}, DOUBLED)).toEqual({...LEFT_ANCHORED, x: 7, y: 2});
    });
});

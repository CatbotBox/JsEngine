import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorUiBox, EditorUiNode} from "../editorProtocol";
import {EMPTY_UI_BOX, intersectedUiBox, uiChildrenOf, uiNodesAt} from "./uiViewNodes";

const ROOT = 1 as Entity;
const PANEL = 2 as Entity;
const BUTTON = 3 as Entity;
const LIST = 4 as Entity;
const SCROLLED_AWAY = 5 as Entity;
const PARTLY_SCROLLED = 6 as Entity;
const OVERLAY = 7 as Entity;
const UNSCALED = 1;

function box(x: number, y: number, width: number, height: number): EditorUiBox {
    return {x, y, width, height};
}

function node(entity: Entity, parent: Entity | null, rect: EditorUiBox, visible: EditorUiBox = rect): EditorUiNode {
    return {entity, parent, rect, visible, rootScale: UNSCALED, placement: parent === null ? "fixed" : "flow"};
}

const LIST_VIEWPORT = box(2, 10, 10, 4);

const NODES: readonly EditorUiNode[] = [
    node(ROOT, null, box(0, 0, 40, 20)),
    node(PANEL, ROOT, box(2, 2, 20, 3)),
    node(BUTTON, PANEL, box(4, 3, 6, 2)),
    node(LIST, ROOT, LIST_VIEWPORT),
    node(SCROLLED_AWAY, LIST, box(2, 6, 10, 2), intersectedUiBox(box(2, 6, 10, 2), LIST_VIEWPORT)),
    node(PARTLY_SCROLLED, LIST, box(2, 9, 10, 2), intersectedUiBox(box(2, 9, 10, 2), LIST_VIEWPORT)),
    node(OVERLAY, null, box(30, 0, 10, 20)),
];

describe("UI view hit testing", () => {
    test("returns every node under the point, the last drawn first, so nested nodes come before their parents", () => {
        expect(uiNodesAt(NODES, {x: 5, y: 4})).toEqual([BUTTON, PANEL, ROOT]);
        expect(uiNodesAt(NODES, {x: 15, y: 4})).toEqual([PANEL, ROOT]);
        expect(uiNodesAt(NODES, {x: 35, y: 1})).toEqual([OVERLAY, ROOT]);
        expect(uiNodesAt(NODES, {x: 50, y: 1})).toEqual([]);
    });

    test("a node scrolled out of its clipping parent is not hit, and a partly scrolled one is hit only where it shows", () => {
        expect(uiNodesAt(NODES, {x: 5, y: 7})).toEqual([ROOT]);
        expect(uiNodesAt(NODES, {x: 5, y: 9.5})).toEqual([ROOT]);
        expect(uiNodesAt(NODES, {x: 5, y: 10.5})).toEqual([PARTLY_SCROLLED, LIST, ROOT]);
        expect(uiNodesAt(NODES, {x: 5, y: 12})).toEqual([LIST, ROOT]);
    });

    test("edges are inclusive at the start and exclusive at the end, like a cell grid", () => {
        expect(uiNodesAt(NODES, {x: 4, y: 3})[0]).toBe(BUTTON);
        expect(uiNodesAt(NODES, {x: 10, y: 3})[0]).toBe(PANEL);
    });

    test("intersections of disjoint boxes are empty, and children are listed in draw order", () => {
        expect(intersectedUiBox(box(0, 0, 2, 2), box(5, 5, 2, 2))).toEqual(EMPTY_UI_BOX);
        expect(intersectedUiBox(box(0, 0, 4, 4), box(2, 1, 4, 4))).toEqual(box(2, 1, 2, 3));
        expect(uiChildrenOf(NODES, LIST).map(child => child.entity)).toEqual([SCROLLED_AWAY, PARTLY_SCROLLED]);
    });
});

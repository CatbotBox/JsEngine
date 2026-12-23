import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, fixedSize, pointerAt, rectOf, stepWith} from "../../testing/uiTestRig";
import {MapTreeSource, shownTreeRow} from "./treeTestRig";
import type {Entity, EntityManager, World} from "../../core";
import type {InputEvent} from "../../input/inputEvent";
import {UNPARENT_TARGET} from "../tree/hierarchyDrop";
import {UiDragDrop} from "../input/uiDragDrop";
import {DRAG_AUTO_SCROLL_INTERVAL_MS, UI_DRAG_DROP_SYSTEMS} from "../input/uiDragDropSystem";
import {UiDraggable} from "../input/uiDraggable";
import {UiDropTarget} from "../input/uiDropTarget";
import {UiEvents} from "../input/uiEvents";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiList} from "./uiList";
import {selectListRows} from "./uiListSelecting";
import {UI_LIST_SYSTEMS} from "./uiListLookSystem";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {draggedTreeKeys, treeDropTargetOf} from "./uiTreeDrop";
import {setTreeNodeExpanded, treeRowAt, treeRowIndexOf} from "./uiTreeNodes";
import {UiTreeSources} from "./uiTreeSources";
import {UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {TREE_HOVER_EXPAND_MS} from "./uiTreeViewSystem";
import {UI_TREE_VIEW_SYSTEMS} from "./uiTreeRenameSystem";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const VIEW_WIDTH = 30;
const VIEW_ROWS = 10;
const SETTLE_STEPS = 3;
const LABEL_COLUMN = 6;
const TOP_EDGE = 0.1;
const MIDDLE = 0.5;
const COLLAPSED = false;
const PLANET = "planet";
const HOVER_STEP_MS = 100;
const SHORT_VIEW_ROWS = 4;
const SCROLLED_TO_END = 4;
const BOTTOM_ROW = 3;
const TOP_ROW = 0;

interface Point {
    readonly x: number;
    readonly y: number;
}

describe("tree drag and drop", () => {
    let world: World;
    let entityManager: EntityManager;
    let view: Entity;
    let drops = 0;

    function frame(...events: readonly InputEvent[]): void {
        stepWith(world, events);
        drops += world.resources.get(UiEvents).of("drop").length;
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function rowOf(key: UiTreeKey): number {
        return treeRowIndexOf(world, view, key);
    }

    function on(key: UiTreeKey, fraction: number = MIDDLE): Point {
        const [x, y, , height] = rectOf(entityManager, shownTreeRow(world, view, key));
        return {x: x + LABEL_COLUMN, y: y + height * fraction};
    }

    function waitFor(ms: number): void {
        for (let waited = 0; waited < ms; waited += HOVER_STEP_MS) world.step(HOVER_STEP_MS);
    }

    function move(to: Point): void {
        frame(pointerAt("pointerMove", to.x, to.y));
    }

    function dragFrom(key: UiTreeKey, over: Point): void {
        const start = on(key);
        frame(pointerAt("pointerMove", start.x, start.y), pointerAt("pointerDown", start.x, start.y));
        move(over);
    }

    function release(at: Point): void {
        frame(pointerAt("pointerUp", at.x, at.y));
    }

    function session(): UiDragDrop {
        return world.resources.get(UiDragDrop);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        world.resources.getOrCreate(UiTreeSources).add(new MapTreeSource(() => view));
        const size = fixedSize(VIEW_WIDTH, VIEW_ROWS);
        view = entityManager.createEntity("planets", [
            new UiTreeView(),
            Object.assign(new UiList(), {selection: "multi"}),
            size,
            Object.assign(new UiDraggable(), {kind: PLANET}),
            Object.assign(new UiDropTarget(), {accepts: [PLANET]}),
        ]);
        drops = 0;
        settle();
    });

    test("a drag carries the selected nodes when it starts on one of them, otherwise only the pressed node", () => {
        selectListRows(world, view, [rowOf("mercury"), rowOf("comet")]);
        settle();
        dragFrom("mercury", on("mars"));
        expect(draggedTreeKeys(world, view)).toEqual(["mercury", "comet"]);
        release(on("mars"));
        dragFrom("phobos", on("earth"));
        expect(draggedTreeKeys(world, view)).toEqual(["phobos"]);
        release(on("earth"));
        expect(drops).toBe(2);
    });

    test("a drop onto or into a dragged node's own subtree is refused, a drop beside it or elsewhere is accepted", () => {
        dragFrom("sun", on("moon"));
        expect([session().targetIndex, session().zone, session().accepted]).toEqual([rowOf("moon"), "onto", false]);
        move(on("sun"));
        expect([session().zone, session().accepted]).toEqual(["onto", false]);
        move(on("sun", TOP_EDGE));
        expect([session().zone, session().accepted]).toEqual(["before", true]);
        move(on("comet"));
        expect([session().targetIndex, session().accepted]).toEqual([rowOf("comet"), true]);
        release(on("moon"));
        expect(drops).toBe(0);
    });

    test("a drop position becomes a parent and the sibling to insert before, an after on an open parent its first child, and below the rows the end of the roots", () => {
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        expect([
            treeDropTargetOf(world, view, rowOf("earth"), "before"),
            treeDropTargetOf(world, view, rowOf("earth"), "onto"),
            treeDropTargetOf(world, view, rowOf("mercury"), "after"),
            treeDropTargetOf(world, view, rowOf("earth"), "after"),
            treeDropTargetOf(world, view, rowOf("mars"), "after"),
            treeDropTargetOf(world, view, rowOf("sun"), "before"),
            treeDropTargetOf(world, view, NO_ROW_INDEX, "after"),
        ]).toEqual([
            {parent: "sun", before: "earth"},
            {parent: "earth", before: null},
            {parent: "sun", before: "earth"},
            {parent: "earth", before: "moon"},
            {parent: "sun", before: null},
            {parent: null, before: "sun"},
            UNPARENT_TARGET,
        ]);
    });

    test("hovering onto a collapsed node with children during a drag rather than beside it expands it after the hover delay; moving away first starts the wait again", () => {
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        const expanded = (): boolean => treeRowAt(world, view, rowOf("mars"))!.expanded;
        dragFrom("mercury", on("mars", TOP_EDGE));
        waitFor(TREE_HOVER_EXPAND_MS * 2);
        expect(expanded()).toBe(false);
        move(on("mars"));
        waitFor(TREE_HOVER_EXPAND_MS - HOVER_STEP_MS);
        move(on("earth"));
        move(on("mars"));
        waitFor(TREE_HOVER_EXPAND_MS - HOVER_STEP_MS);
        expect(expanded()).toBe(false);
        world.step(HOVER_STEP_MS);
        world.step(HOVER_STEP_MS);
        expect(expanded()).toBe(true);
        expect(rowOf("phobos")).toBe(rowOf("mars") + 1);
        release(on("comet"));
    });

    test("dragging near the bottom or top edge of a scrolling tree scrolls it a row at a time, up to its ends", () => {
        componentOf(entityManager, view, UiSize).height = SHORT_VIEW_ROWS;
        settle();
        const scroll = componentOf(entityManager, view, UiScroll);
        const rect = componentOf(entityManager, view, UiRect);
        const bottom = {x: rect.x + LABEL_COLUMN, y: rect.y + BOTTOM_ROW + MIDDLE};
        dragFrom("sun", bottom);
        const scrolls: number[] = [];
        for (let step = 0; step < SCROLLED_TO_END + 2; step++) {
            world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
            scrolls.push(scroll.scrollY);
        }
        expect(scrolls).toEqual([1, 2, 3, 4, 4, 4]);
        move({x: bottom.x, y: rect.y + TOP_ROW + MIDDLE});
        world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
        world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
        expect(scroll.scrollY).toBeLessThan(SCROLLED_TO_END);
        release(on("comet"));
        const settled = scroll.scrollY;
        world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
        expect(scroll.scrollY).toBe(settled);
    });
});

import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, EntityQuery, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {UNPARENT_TARGET} from "../tree/hierarchyDrop";
import {UiDragDrop} from "../input/uiDragDrop";
import {DRAG_AUTO_SCROLL_INTERVAL_MS} from "../input/uiDragDropSystem";
import {UI_DRAG_DROP_SYSTEMS} from "../input/uiDragDropSystems";
import {UiDraggable} from "../input/uiDraggable";
import {UiDropTarget} from "../input/uiDropTarget";
import {UiEvents} from "../input/uiEvents";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiList} from "./uiList";
import {UiListRow} from "./uiListRow";
import {selectListRows} from "./uiListSelecting";
import {UI_LIST_SYSTEMS} from "./uiListSystems";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {draggedTreeKeys, treeDropTargetOf} from "./uiTreeDrop";
import {setTreeNodeExpanded, treeRowAt, treeRowIndexOf} from "./uiTreeNodes";
import {UiTreeSources} from "./uiTreeSources";
import type {UiTreeSource} from "./uiTreeSources";
import {UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {TREE_HOVER_EXPAND_MS} from "./uiTreeViewSystem";
import {UI_TREE_VIEW_SYSTEMS} from "./uiTreeViewSystems";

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
const NO_KEYS: readonly UiTreeKey[] = [];
const ENABLED_ONLY = {includeEntity: true as const};
const HOVER_STEP_MS = 100;
const SHORT_VIEW_ROWS = 4;
const SCROLLED_TO_END = 4;
const BOTTOM_ROW = 3;
const TOP_ROW = 0;

const PLANETS: ReadonlyMap<UiTreeKey, readonly UiTreeKey[]> = new Map<UiTreeKey, readonly UiTreeKey[]>([
    ["sun", ["mercury", "earth", "mars"]],
    ["earth", ["moon"]],
    ["mars", ["phobos", "deimos"]],
]);
const PLANET_ROOTS: readonly UiTreeKey[] = ["sun", "comet"];

interface Point {
    readonly x: number;
    readonly y: number;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

class PlanetSource implements UiTreeSource {
    public constructor(private readonly _view: () => Entity) {
    }

    public sourcesTreeOf(view: Entity): boolean {
        return view === this._view();
    }

    public versionOf(): number {
        return 0;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return PLANET_ROOTS;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return PLANETS.get(key) ?? NO_KEYS;
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return String(key);
    }
}

describe("tree drag and drop", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let view: Entity;
    let drops = 0;

    function frame(...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
        drops += world.resources.get(UiEvents).of("drop").length;
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function rowOf(key: UiTreeKey): number {
        return treeRowIndexOf(world, view, key);
    }

    function on(key: UiTreeKey, fraction: number = MIDDLE): Point {
        const index = rowOf(key);
        let row: Entity | undefined;
        new EntityQuery(world, [UiListRow]).stream({read: {row: UiListRow}}, ENABLED_ONLY).forEach(({entity, row: listRow}) => {
            if (listRow.list === view && listRow.index === index) row = entity;
        });
        if (row === undefined) throw new Error(`no shown row holds ${key}`);
        const rect = component(entityManager, row, UiRect);
        return {x: rect.x + LABEL_COLUMN, y: rect.y + rect.height * fraction};
    }

    function dragFrom(key: UiTreeKey, over: Point): void {
        const start = on(key);
        frame({type: "pointerMove", ...start, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, ...start, ...NO_MODIFIERS});
        frame({type: "pointerMove", ...over, ...NO_MODIFIERS});
    }

    function release(at: Point): void {
        frame({type: "pointerUp", button: PointerButton.Left, ...at, ...NO_MODIFIERS});
    }

    function session(): UiDragDrop {
        return world.resources.get(UiDragDrop);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        world.resources.getOrCreate(UiTreeSources).add(new PlanetSource(() => view));
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: VIEW_WIDTH, height: VIEW_ROWS});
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
        frame({type: "pointerMove", ...on("sun"), ...NO_MODIFIERS});
        expect([session().zone, session().accepted]).toEqual(["onto", false]);
        frame({type: "pointerMove", ...on("sun", TOP_EDGE), ...NO_MODIFIERS});
        expect([session().zone, session().accepted]).toEqual(["before", true]);
        frame({type: "pointerMove", ...on("comet"), ...NO_MODIFIERS});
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

    test("hovering onto a collapsed node with children during a drag expands it after the hover delay; moving away first starts the wait again", () => {
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        dragFrom("mercury", on("mars"));
        const expanded = (): boolean => treeRowAt(world, view, rowOf("mars"))!.expanded;
        for (let waited = 0; waited < TREE_HOVER_EXPAND_MS - HOVER_STEP_MS; waited += HOVER_STEP_MS) world.step(HOVER_STEP_MS);
        frame({type: "pointerMove", ...on("earth"), ...NO_MODIFIERS});
        frame({type: "pointerMove", ...on("mars"), ...NO_MODIFIERS});
        for (let waited = 0; waited < TREE_HOVER_EXPAND_MS - HOVER_STEP_MS; waited += HOVER_STEP_MS) world.step(HOVER_STEP_MS);
        expect(expanded()).toBe(false);
        world.step(HOVER_STEP_MS);
        world.step(HOVER_STEP_MS);
        expect(expanded()).toBe(true);
        expect(rowOf("phobos")).toBe(rowOf("mars") + 1);
        release(on("comet"));
    });

    test("a node hovered beside rather than onto, or one without children, does not expand", () => {
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        dragFrom("mercury", on("mars", TOP_EDGE));
        for (let waited = 0; waited <= TREE_HOVER_EXPAND_MS * 2; waited += HOVER_STEP_MS) world.step(HOVER_STEP_MS);
        expect(treeRowAt(world, view, rowOf("mars"))!.expanded).toBe(false);
        release(on("comet"));
    });

    test("dragging near the bottom or top edge of a scrolling tree scrolls it a row at a time, up to its ends", () => {
        component(entityManager, view, UiSize).height = SHORT_VIEW_ROWS;
        settle();
        const scroll = component(entityManager, view, UiScroll);
        const rect = component(entityManager, view, UiRect);
        const bottom = {x: rect.x + LABEL_COLUMN, y: rect.y + BOTTOM_ROW + MIDDLE};
        dragFrom("sun", bottom);
        const scrolls: number[] = [];
        for (let step = 0; step < SCROLLED_TO_END + 2; step++) {
            world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
            scrolls.push(scroll.scrollY);
        }
        expect(scrolls).toEqual([1, 2, 3, 4, 4, 4]);
        frame({type: "pointerMove", x: bottom.x, y: rect.y + TOP_ROW + MIDDLE, ...NO_MODIFIERS});
        world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
        world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
        expect(scroll.scrollY).toBeLessThan(SCROLLED_TO_END);
        release(on("comet"));
        const settled = scroll.scrollY;
        world.step(DRAG_AUTO_SCROLL_INTERVAL_MS);
        expect(scroll.scrollY).toBe(settled);
    });
});

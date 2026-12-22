import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, EntityQuery, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiList} from "./uiList";
import {UiListRow} from "./uiListRow";
import {selectListRows} from "./uiListSelecting";
import {UiListSelection} from "./uiListSelection";
import {UI_LIST_SYSTEMS} from "./uiListLookSystem";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {UiText} from "../node/uiText";
import type {UiDropZone} from "../tree/hierarchyDrop";
import {movedTreeKeys} from "./uiTreeDrop";
import {revealTreeNode, setTreeNodeExpanded, treeRowAt, treeRowIndexOf} from "./uiTreeNodes";
import {UiTreeSources} from "./uiTreeSources";
import {UiTreeTheme} from "./uiTreeTheme";
import type {UiTreeSource} from "./uiTreeSources";
import {DEFAULT_TREE_INDENT_COLUMNS, TREE_DISCLOSURE_COLUMNS, UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewRow} from "./uiTreeViewRow";
import {UI_TREE_VIEW_SYSTEMS} from "./uiTreeRenameSystem";
import {UiTreeViewState} from "./uiTreeViewState";
import {ComponentSchemaRegistry} from "../../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../../scene/engineComponentSchemas";
import {serializeWorld} from "../../scene/sceneSerialization";
import {deserializeInto} from "../../scene/sceneDeserialization";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const VIEW_WIDTH = 30;
const VIEW_ROWS = 6;
const SETTLE_STEPS = 3;
const ROW_PADDING_X = 1;
const DEEP_CHAIN_LENGTH = 30;
const FRACTIONAL_INDENT_COLUMNS = 1.5;
const NARROW_DISCLOSURE_COLUMNS = 1.25;
const NO_KEYS: readonly UiTreeKey[] = [];
const COLLAPSED = false;
const EXPANDED = true;
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
const ENABLED_ONLY = {includeEntity: true as const};

interface MoveRecord {
    readonly index: number;
    readonly zone: UiDropZone;
    readonly keys: readonly UiTreeKey[];
}

const PLANETS: ReadonlyMap<UiTreeKey, readonly UiTreeKey[]> = new Map<UiTreeKey, readonly UiTreeKey[]>([
    ["sun", ["mercury", "earth", "mars"]],
    ["earth", ["moon"]],
    ["mars", ["phobos", "deimos"]],
]);
const PLANET_ROOTS: readonly UiTreeKey[] = ["sun", "comet"];
const MIXED_ROOTS: readonly UiTreeKey[] = ["sun", 1, "comet"];
const MIXED_CHILDREN: ReadonlyMap<UiTreeKey, readonly UiTreeKey[]> = new Map<UiTreeKey, readonly UiTreeKey[]>([
    ["sun", ["earth", 2]],
    [1, [3, "moon"]],
    ["comet", [7]],
]);

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

class MapTreeSource implements UiTreeSource {
    public version = 0;

    public constructor(private readonly _view: () => Entity, public roots: readonly UiTreeKey[], public children: ReadonlyMap<UiTreeKey, readonly UiTreeKey[]>) {
    }

    public sourcesTreeOf(view: Entity): boolean {
        return view === this._view();
    }

    public versionOf(): number {
        return this.version;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return this.roots;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return this.children.get(key) ?? NO_KEYS;
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return String(key);
    }
}

describe("UiTreeViewSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let view: Entity;
    let source: MapTreeSource;
    let changes = 0;
    let moves: MoveRecord[] = [];

    function frame(...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
        const uiEvents = world.resources.get(UiEvents);
        changes += uiEvents.of("change").filter(event => event.target === view).length;
        for (const move of uiEvents.of("move")) moves.push({index: move.index, zone: move.zone, keys: [...movedTreeKeys(world, move.target)]});
    }

    function rowOf(key: UiTreeKey): number {
        return treeRowIndexOf(world, view, key);
    }

    function movesAfter(selected: readonly UiTreeKey[], cursor: UiTreeKey, arrow: Key): MoveRecord[] {
        selectListRows(world, view, selected.map(rowOf));
        selection().cursor = rowOf(cursor);
        settle();
        moves = [];
        keys(arrow, ALT);
        return moves;
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function keys(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        frame(...tap(key, modifiers));
        frame();
    }

    function shownKeys(): string[] {
        const rows: string[] = [];
        for (let index = 0; treeRowAt(world, view, index) !== undefined; index++) {
            const row = treeRowAt(world, view, index)!;
            rows.push(`${row.depth}:${row.key}`);
        }
        return rows;
    }

    function selection(): UiListSelection {
        return component(entityManager, view, UiListSelection);
    }

    function selectedKeys(): UiTreeKey[] {
        return selection().selected.map(index => treeRowAt(world, view, index)!.key);
    }

    function cursorKey(): UiTreeKey | undefined {
        return treeRowAt(world, view, selection().cursor)?.key;
    }

    function rowShowing(key: UiTreeKey): Entity {
        const index = treeRowIndexOf(world, view, key);
        let found: Entity | undefined;
        new EntityQuery(world, [UiListRow]).stream({read: {row: UiListRow}}, ENABLED_ONLY).forEach(({entity, row}) => {
            if (row.list === view && row.index === index) found = entity;
        });
        if (found === undefined) throw new Error(`no shown row holds ${key}`);
        return found;
    }

    function pressColumn(key: UiTreeKey, column: number, modifiers: Modifiers = NO_MODIFIERS): void {
        const rect = component(entityManager, rowShowing(key), UiRect);
        const x = rect.x + ROW_PADDING_X + column + 0.5, y = rect.y + rect.height / 2;
        frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...modifiers});
        frame({type: "pointerUp", button: PointerButton.Left, x, y, ...modifiers});
    }

    function createView(fields: Partial<UiTreeView> = {}): void {
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: VIEW_WIDTH, height: VIEW_ROWS});
        view = entityManager.createEntity("planets", [Object.assign(new UiTreeView(), fields), Object.assign(new UiList(), {selection: "multi"}), size]);
        settle();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        source = new MapTreeSource(() => view, PLANET_ROOTS, PLANETS);
        world.resources.getOrCreate(UiTreeSources).add(source);
        changes = 0;
        moves = [];
    });

    test("a tree view brings a list and flattens its source depth first, the row count following every expand and collapse", () => {
        createView();
        expect(entityManager.hasComponent(view, UiList)).toBe(true);
        expect(shownKeys()).toEqual(["0:sun", "1:mercury", "1:earth", "2:moon", "1:mars", "2:phobos", "2:deimos", "0:comet"]);
        expect(component(entityManager, view, UiList).rowCount).toBe(8);
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:mercury", "1:earth", "2:moon", "1:mars", "0:comet"]);
        setTreeNodeExpanded(world, view, "sun", COLLAPSED);
        settle();
        expect([shownKeys(), component(entityManager, view, UiList).rowCount]).toEqual([["0:sun", "0:comet"], 2]);
        setTreeNodeExpanded(world, view, "sun", EXPANDED);
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:mercury", "1:earth", "2:moon", "1:mars", "0:comet"]);
    });

    test("a view that starts collapsed shows only its roots until a node is expanded", () => {
        createView({startCollapsed: true});
        expect(shownKeys()).toEqual(["0:sun", "0:comet"]);
        setTreeNodeExpanded(world, view, "sun", EXPANDED);
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:mercury", "1:earth", "1:mars", "0:comet"]);
    });

    test("the selection, anchor and cursor keep their nodes across a rebuild, and a hidden cursor moves to its nearest shown ancestor", () => {
        createView();
        selectListRows(world, view, [treeRowIndexOf(world, view, "phobos"), treeRowIndexOf(world, view, "comet"), treeRowIndexOf(world, view, "earth")]);
        selection().cursor = treeRowIndexOf(world, view, "deimos");
        settle();
        setTreeNodeExpanded(world, view, "earth", COLLAPSED);
        settle();
        expect([selectedKeys(), cursorKey(), changes]).toEqual([["earth", "phobos", "comet"], "deimos", 0]);
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        expect([selectedKeys(), cursorKey(), changes]).toEqual([["earth", "comet"], "mars", 1]);
        expect(treeRowAt(world, view, selection().anchor)?.key).toBe("earth");
    });

    test("Right expands a collapsed node, then moves to its first child; Left collapses an expanded node, then moves to its parent", () => {
        createView({startCollapsed: true});
        world.resources.getOrCreate(UiFocus).focus(view);
        keys(Key.Down);
        expect(cursorKey()).toBe("sun");
        keys(Key.Right);
        expect([shownKeys().length, cursorKey()]).toEqual([5, "sun"]);
        keys(Key.Right);
        expect([cursorKey(), selectedKeys()]).toEqual(["mercury", ["mercury"]]);
        keys(Key.Right);
        expect([cursorKey(), shownKeys().length]).toEqual(["mercury", 5]);
        keys(Key.Left);
        expect([cursorKey(), selectedKeys()]).toEqual(["sun", ["sun"]]);
        keys(Key.Left);
        expect([shownKeys(), cursorKey()]).toEqual([["0:sun", "0:comet"], "sun"]);
        keys(Key.Left);
        expect(cursorKey()).toBe("sun");
        keys(Key.Right, SHIFT);
        expect(shownKeys().length).toBe(2);
    });

    test("Alt+Up and Alt+Down ask the app to move the cursor's node past one shown sibling, at a drop position, and leave the cursor in place", () => {
        createView();
        world.resources.getOrCreate(UiFocus).focus(view);
        expect(movesAfter(["earth"], "earth", Key.Up)).toEqual([{index: rowOf("mercury"), zone: "before", keys: ["earth"]}]);
        expect([cursorKey(), selectedKeys(), shownKeys()[2]]).toEqual(["earth", ["earth"], "1:earth"]);
        expect(movesAfter(["mercury"], "mercury", Key.Down)).toEqual([{index: rowOf("mars"), zone: "before", keys: ["mercury"]}]);
        expect(movesAfter(["earth"], "earth", Key.Down)).toEqual([{index: rowOf("sun"), zone: "onto", keys: ["earth"]}]);
        expect(movesAfter(["comet"], "comet", Key.Up)).toEqual([{index: rowOf("sun"), zone: "before", keys: ["comet"]}]);
        expect(movesAfter(["sun"], "sun", Key.Down)).toEqual([{index: NO_ROW_INDEX, zone: "after", keys: ["sun"]}]);
        expect([movesAfter(["mercury"], "mercury", Key.Up), movesAfter(["mars"], "mars", Key.Down), movesAfter(["phobos"], "phobos", Key.Up)]).toEqual([[], [], []]);
        expect(cursorKey()).toBe("phobos");
    });

    test("a cursor on a selected node moves the selection in row order past the siblings that are not moving; off the selection only the cursor's node moves; a move into a moving node is not asked for", () => {
        createView();
        world.resources.getOrCreate(UiFocus).focus(view);
        expect(movesAfter(["earth", "mercury"], "earth", Key.Down)).toEqual([{index: rowOf("sun"), zone: "onto", keys: ["mercury", "earth"]}]);
        expect(movesAfter(["earth", "mercury"], "earth", Key.Up)).toEqual([]);
        expect(movesAfter(["comet"], "mercury", Key.Down)).toEqual([{index: rowOf("mars"), zone: "before", keys: ["mercury"]}]);
        expect(movesAfter(["sun", "earth"], "earth", Key.Up)).toEqual([]);
    });

    test("a press on a node's disclosure toggles it and selects its row; a press on its label only selects", () => {
        createView();
        const marsDisclosure = DEFAULT_TREE_INDENT_COLUMNS;
        pressColumn("mars", marsDisclosure);
        expect([shownKeys().includes("2:phobos"), selectedKeys()]).toEqual([false, ["mars"]]);
        pressColumn("mars", marsDisclosure + TREE_DISCLOSURE_COLUMNS);
        expect([shownKeys().includes("2:phobos"), selectedKeys()]).toEqual([false, ["mars"]]);
        pressColumn("mars", marsDisclosure + 1);
        expect(shownKeys().includes("2:phobos")).toBe(true);
        pressColumn("mercury", 2);
        expect([shownKeys().length, selectedKeys()]).toEqual([8, ["mercury"]]);
    });

    test("a fractional indent and the theme's disclosure width bound the disclosure a press toggles", () => {
        world.resources.insert(Object.assign(new UiTreeTheme(), {disclosureColumns: NARROW_DISCLOSURE_COLUMNS}));
        createView({indentColumns: FRACTIONAL_INDENT_COLUMNS});
        pressColumn("mars", Math.floor(FRACTIONAL_INDENT_COLUMNS));
        expect([shownKeys().includes("2:phobos"), selectedKeys()]).toEqual([true, ["mars"]]);
        pressColumn("mars", Math.ceil(FRACTIONAL_INDENT_COLUMNS));
        expect(shownKeys().includes("2:phobos")).toBe(false);
    });

    test("bumping the source version rebuilds the rows and relabels the rows already shown", () => {
        createView();
        source.children = new Map([...PLANETS, ["comet", ["tail"]]]);
        settle();
        expect(shownKeys().includes("1:tail")).toBe(false);
        source.version++;
        settle();
        expect(shownKeys().slice(-2)).toEqual(["0:comet", "1:tail"]);
        expect(component(entityManager, rowShowing("tail"), UiText).text).toBe("tail");
        source.roots = [...PLANET_ROOTS].reverse();
        source.version++;
        settle();
        expect(shownKeys().slice(0, 3)).toEqual(["0:comet", "1:tail", "0:sun"]);
        expect([0, 1, 2].map(index => component(entityManager, rowShowing(treeRowAt(world, view, index)!.key), UiText).text)).toEqual(["comet", "tail", "sun"]);
    });

    test("each row shows its node's label after its indent and disclosure, and carries the node it shows", () => {
        createView({indentColumns: 3});
        const moon = rowShowing("moon");
        const text = component(entityManager, moon, UiText);
        expect([text.text, text.leadingColumns]).toEqual(["moon", 2 * 3 + TREE_DISCLOSURE_COLUMNS]);
        const treeRow = component(entityManager, moon, UiTreeViewRow);
        expect([treeRow.view, treeRow.key, treeRow.depth, treeRow.hasChildren, treeRow.expanded]).toEqual([view, "moon", 2, false, false]);
        const mars = component(entityManager, rowShowing("mars"), UiTreeViewRow);
        expect([mars.depth, mars.hasChildren, mars.expanded]).toEqual([1, true, true]);
        setTreeNodeExpanded(world, view, "earth", COLLAPSED);
        settle();
        const recycled = component(entityManager, rowShowing("mars"), UiText);
        expect([recycled.text, recycled.leadingColumns]).toEqual(["mars", 3 + TREE_DISCLOSURE_COLUMNS]);
    });

    test("typing jumps to a node by its label with no label provider of the app's own", () => {
        createView();
        world.resources.getOrCreate(UiFocus).focus(view);
        settle();
        frame({type: "text", text: "p"});
        frame();
        expect(cursorKey()).toBe("phobos");
    });

    test("a search shows the matching nodes and their ancestors, and clearing it brings back the collapsed tree", () => {
        createView({startCollapsed: true});
        component(entityManager, view, UiTreeView).search = " MOON ";
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:earth", "2:moon"]);
        component(entityManager, view, UiTreeView).search = "";
        settle();
        expect(shownKeys()).toEqual(["0:sun", "0:comet"]);
    });

    test("collapsing a search result hides its matches, and expanding it shows them again, leaving the tree's own collapses alone", () => {
        createView();
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        const tree = component(entityManager, view, UiTreeView);
        tree.search = "o";
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:earth", "2:moon", "1:mars", "2:phobos", "2:deimos", "0:comet"]);
        setTreeNodeExpanded(world, view, "earth", COLLAPSED);
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:earth", "1:mars", "2:phobos", "2:deimos", "0:comet"]);
        expect(treeRowAt(world, view, rowOf("earth"))?.expanded).toBe(false);
        setTreeNodeExpanded(world, view, "earth", EXPANDED);
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:earth", "2:moon", "1:mars", "2:phobos", "2:deimos", "0:comet"]);
        setTreeNodeExpanded(world, view, "sun", COLLAPSED);
        settle();
        expect(shownKeys()).toEqual(["0:sun", "0:comet"]);
        tree.search = "";
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:mercury", "1:earth", "2:moon", "1:mars", "0:comet"]);
    });

    test("changing or clearing a search forgets the results collapsed under it", () => {
        createView();
        const tree = component(entityManager, view, UiTreeView);
        tree.search = "o";
        settle();
        setTreeNodeExpanded(world, view, "sun", COLLAPSED);
        settle();
        expect(shownKeys()).toEqual(["0:sun", "0:comet"]);
        tree.search = "moon";
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:earth", "2:moon"]);
        setTreeNodeExpanded(world, view, "sun", COLLAPSED);
        settle();
        tree.search = "";
        settle();
        tree.search = "moon";
        settle();
        expect(shownKeys()).toEqual(["0:sun", "1:earth", "2:moon"]);
    });

    test("Left collapses a search result and Right expands it again", () => {
        createView();
        component(entityManager, view, UiTreeView).search = "moon";
        settle();
        world.resources.getOrCreate(UiFocus).focus(view);
        selection().cursor = rowOf("earth");
        settle();
        keys(Key.Left);
        expect([shownKeys(), cursorKey()]).toEqual([["0:sun", "1:earth"], "earth"]);
        keys(Key.Right);
        expect([shownKeys(), cursorKey()]).toEqual([["0:sun", "1:earth", "2:moon"], "earth"]);
    });

    test("revealing a hidden node expands its ancestors and scrolls its row into view", () => {
        const chain = Array.from({length: DEEP_CHAIN_LENGTH}, (_, index) => `n${index}`);
        source.roots = [chain[0]];
        source.children = new Map(chain.slice(0, -1).map((key, index) => [key, [chain[index + 1]]]));
        createView({startCollapsed: true});
        expect(shownKeys()).toEqual(["0:n0"]);
        revealTreeNode(world, view, chain[DEEP_CHAIN_LENGTH - 1]);
        settle();
        expect(shownKeys().length).toBe(DEEP_CHAIN_LENGTH);
        expect(component(entityManager, view, UiScroll).scrollY).toBe(DEEP_CHAIN_LENGTH - VIEW_ROWS);
        expect(treeRowIndexOf(world, view, "missing")).toBe(NO_ROW_INDEX);
    });

    test("collapsed nodes keyed by numbers and strings survive a world snapshot reloaded into a fresh world, as hot reload does", () => {
        source.roots = MIXED_ROOTS;
        source.children = MIXED_CHILDREN;
        createView();
        setTreeNodeExpanded(world, view, "sun", COLLAPSED);
        setTreeNodeExpanded(world, view, 1, COLLAPSED);
        settle();
        const collapsed = shownKeys();
        expect(collapsed).toEqual(["0:sun", "0:1", "0:comet", "1:7"]);
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const saved = serializeWorld(world, registry);
        const reloaded = new World({platform: new MemoryPlatform()});
        createSystems(reloaded, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS]);
        const reloadedView = deserializeInto(reloaded, registry, saved.document).entities[saved.entities.indexOf(view)];
        reloaded.resources.getOrCreate(UiTreeSources).add(new MapTreeSource(() => reloadedView, MIXED_ROOTS, MIXED_CHILDREN));
        for (let step = 0; step < SETTLE_STEPS; step++) reloaded.step();
        const reloadedRows: string[] = [];
        for (let index = 0; treeRowAt(reloaded, reloadedView, index) !== undefined; index++) {
            const row = treeRowAt(reloaded, reloadedView, index)!;
            reloadedRows.push(`${row.depth}:${row.key}`);
        }
        const toggled = component(reloaded.entityManager, reloadedView, UiTreeViewState).toggled;
        expect([reloadedRows, toggled.has("sun"), toggled.has(1), toggled.size]).toEqual([collapsed, true, true, 2]);
    });
});

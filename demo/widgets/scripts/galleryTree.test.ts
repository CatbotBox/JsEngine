import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, NULL_ENTITY, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, Modifiers} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {
    NO_ROW_INDEX,
    selectListRows,
    treeRenameFieldOf,
    treeRowAt,
    treeRowIndexOf,
    UI_INPUT_SYSTEMS,
    UI_LIST_SYSTEMS,
    UI_MENU_SYSTEMS,
    UI_POPUP_SYSTEMS,
    UI_TOOLTIP_SYSTEMS,
    UI_TREE_VIEW_SYSTEMS,
    UiEvents,
    UiFocus,
    UiList,
    UiListSelection,
    UiSize,
    UiText,
    UiTreeSources,
    UiTreeView,
} from "@jsengine/engine/ui";
import type {UiTreeKey} from "@jsengine/engine/ui";
import {ComponentSchemaRegistry, deserializeInto, registerEngineComponentSchemas, serializeWorld} from "@jsengine/engine/scene";
import type {FieldSchema} from "@jsengine/engine/scene";
import {GalleryTreeEdits, GalleryTreeLabel, GalleryTreeSiblings, GalleryTreeView, ROOT_SIBLINGS_PARENT} from "./components";
import {GalleryTreeSystem} from "./galleryTree";
import {GALLERY_TREE_NODES} from "./galleryTreeSource";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const VIEW_WIDTH = 40;
const VIEW_ROWS = 12;
const SETTLE_STEPS = 3;
const SHOWN_ROOTS = 3;
const ROOT_DEPTH = 0;
const FIRST_ROOT = 0;
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const LAST_MOVE_FIELD = /last move (.+?) {2}\|/;
const ADDED_NODE = GALLERY_TREE_NODES;
const RENAMED_LABEL = "renamed root";
const EDITED_ROWS = 2;
const SIBLINGS_FIELDS: readonly FieldSchema[] = [{key: "parent", kind: "number"}, {key: "children", kind: "list", element: {kind: "number"}}];
const LABEL_FIELDS: readonly FieldSchema[] = [{key: "key", kind: "number"}, {key: "label", kind: "string", nullable: false}];
const TREE_EDITS_FIELDS: readonly FieldSchema[] = [
    {key: "siblings", kind: "list", element: {kind: "struct", typeName: "GalleryTreeSiblings", create: () => new GalleryTreeSiblings(), fields: SIBLINGS_FIELDS}},
    {key: "labels", kind: "list", element: {kind: "struct", typeName: "GalleryTreeLabel", create: () => new GalleryTreeLabel(), fields: LABEL_FIELDS}},
];
const TREE_VIEW_FIELDS: readonly FieldSchema[] = [{key: "status", kind: "entity", nullable: true}];
const GALLERY_TREE_TEST_SYSTEMS =[...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_MENU_SYSTEMS, GalleryTreeSystem];

function tap(key: Key, modifiers: Modifiers): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

describe("GalleryTreeSystem", () => {
    let world: World;
    let view: Entity;
    let status: Entity;

    function frame(...events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function firstRoots(): UiTreeKey[] {
        const roots: UiTreeKey[] = [];
        for (let index = 0; roots.length < SHOWN_ROOTS && treeRowAt(world, view, index) !== undefined; index++) {
            const row = treeRowAt(world, view, index)!;
            if (row.depth === ROOT_DEPTH) roots.push(row.key);
        }
        return roots;
    }

    function cursorKey(): UiTreeKey | undefined {
        return treeRowAt(world, view, world.entityManager.getComponent<UiListSelection>(view, UiListSelection)!.cursor)?.key;
    }

    function lastMove(): string | undefined {
        return LAST_MOVE_FIELD.exec(world.entityManager.getComponent<UiText>(status, UiText)!.text)?.[1];
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, GALLERY_TREE_TEST_SYSTEMS);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        status = entityManager.createEntity("status", [new UiText()]);
        view = entityManager.createEntity("tree", [
            Object.assign(new UiTreeView(), {startCollapsed: true}),
            Object.assign(new UiList(), {selection: "multi"}),
            Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: VIEW_WIDTH, height: VIEW_ROWS}),
            Object.assign(new GalleryTreeView(), {status}),
        ]);
        settle();
        world.resources.getOrCreate(UiFocus).focus(view);
        selectListRows(world, view, [treeRowIndexOf(world, view, FIRST_ROOT)]);
        settle();
    });

    test("Alt+Down moves the focused node below its next sibling and Alt+Up moves it back, the cursor following it and the status naming the move", () => {
        expect(firstRoots()).toEqual([0, 1, 2]);
        frame(...tap(Key.Down, ALT));
        settle();
        expect([firstRoots(), cursorKey(), lastMove()]).toEqual([[1, 0, 2], FIRST_ROOT, "world 0000 before world 0002"]);
        frame(...tap(Key.Up, ALT));
        settle();
        expect([firstRoots(), cursorKey(), lastMove()]).toEqual([[0, 1, 2], FIRST_ROOT, "world 0000 before world 0001"]);
    });

    function chooseFromNodeMenu(...keys: readonly Key[]): string[] {
        frame(...tap(Key.F10, SHIFT));
        settle();
        const chosen: string[] = [];
        for (const key of keys) {
            frame(...tap(key, NO_MODIFIERS));
            chosen.push(...world.resources.get(UiEvents).of("choose").map(event => event.id));
            settle();
        }
        return chosen;
    }

    test("Add > Child Node from the cursor node's menu adds a child under it and reveals it; Delete removes the node", () => {
        expect(treeRowIndexOf(world, view, ADDED_NODE)).toBe(NO_ROW_INDEX);
        expect(chooseFromNodeMenu(Key.End, Key.Right, Key.Enter)).toEqual(["tree.add.child"]);
        const added = treeRowIndexOf(world, view, ADDED_NODE);
        let parentRow = added - 1;
        while (parentRow > 0 && treeRowAt(world, view, parentRow)!.depth !== ROOT_DEPTH) parentRow--;
        expect([treeRowAt(world, view, parentRow)?.key, treeRowAt(world, view, added)?.depth, treeRowAt(world, view, added + 1)?.depth]).toEqual([FIRST_ROOT, ROOT_DEPTH + 1, ROOT_DEPTH]);
        selectListRows(world, view, [treeRowIndexOf(world, view, FIRST_ROOT)]);
        settle();
        expect(chooseFromNodeMenu(Key.Down, Key.Down, Key.Enter)).toEqual(["tree.delete"]);
        expect(firstRoots()).toEqual([1, 2, 3]);
    });

    test("Rename from the cursor node's menu starts the inline rename, with focus back on the tree first", () => {
        expect(chooseFromNodeMenu(Key.Down, Key.Enter)).toEqual(["tree.rename"]);
        expect(treeRenameFieldOf(world, view) === NULL_ENTITY).toBe(false);
    });

    function shownRows(shownIn: World, shownView: Entity): string[] {
        const source = shownIn.resources.get(UiTreeSources).sourceFor(shownView)!;
        const rows: string[] = [];
        for (let index = 0; index < VIEW_ROWS && treeRowAt(shownIn, shownView, index) !== undefined; index++) {
            const row = treeRowAt(shownIn, shownView, index)!;
            rows.push(`${row.depth}:${source.labelOf(shownView, row.key)}`);
        }
        return rows;
    }

    test("the round trip below registers every field of the gallery tree components and their saved parts", () => {
        const keysOf = (fields: readonly FieldSchema[]): string[] => fields.map(field => field.key).sort();
        const instanceKeys = (instance: object): string[] => Object.keys(instance).sort();
        expect([keysOf(TREE_VIEW_FIELDS), keysOf(TREE_EDITS_FIELDS), keysOf(SIBLINGS_FIELDS), keysOf(LABEL_FIELDS)])
            .toEqual([instanceKeys(new GalleryTreeView()), instanceKeys(new GalleryTreeEdits()), instanceKeys(new GalleryTreeSiblings()), instanceKeys(new GalleryTreeLabel())]);
    });

    test("a move, a rename and an added node survive a world snapshot reloaded into a fresh world, which saves only the edits", () => {
        frame(...tap(Key.Down, ALT));
        settle();
        expect(chooseFromNodeMenu(Key.Down, Key.Enter)).toEqual(["tree.rename"]);
        frame({type: "text", text: RENAMED_LABEL});
        settle();
        frame(...tap(Key.Enter, NO_MODIFIERS));
        settle();
        expect(chooseFromNodeMenu(Key.End, Key.Right, Key.Enter)).toEqual(["tree.add.child"]);
        const edited = shownRows(world, view);
        expect(edited.slice(0, EDITED_ROWS)).toEqual(["0:world 0001", `0:${RENAMED_LABEL}`]);
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        registry.registerGeneratedComponent(GalleryTreeView, "GalleryTreeView", TREE_VIEW_FIELDS);
        registry.registerGeneratedComponent(GalleryTreeEdits, "GalleryTreeEdits", TREE_EDITS_FIELDS);
        const saved = serializeWorld(world, registry);
        const reloaded = new World({platform: new MemoryPlatform()});
        createSystems(reloaded, GALLERY_TREE_TEST_SYSTEMS);
        const reloadedView = deserializeInto(reloaded, registry, saved.document).entities[saved.entities.indexOf(view)];
        for (let step = 0; step < SETTLE_STEPS; step++) reloaded.step();
        const edits = reloaded.entityManager.getComponent<GalleryTreeEdits>(reloadedView, GalleryTreeEdits)!;
        expect([edits.siblings.map(siblings => siblings.parent), edits.labels.map(label => label.key)]).toEqual([[ROOT_SIBLINGS_PARENT, FIRST_ROOT], [FIRST_ROOT, ADDED_NODE]]);
        expect(shownRows(reloaded, reloadedView)).toEqual(edited);
    });
});

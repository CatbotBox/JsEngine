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
    UiTreeView,
} from "@jsengine/engine/ui";
import type {UiTreeKey} from "@jsengine/engine/ui";
import {GalleryTreeView} from "./components";
import {GALLERY_TREE_NODES, GalleryTreeSystem} from "./galleryTree";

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
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_MENU_SYSTEMS, GalleryTreeSystem]);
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
});

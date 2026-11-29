import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, Modifiers} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {
    selectListRows,
    treeRowAt,
    treeRowIndexOf,
    UI_INPUT_SYSTEMS,
    UI_LIST_SYSTEMS,
    UI_TREE_VIEW_SYSTEMS,
    UiFocus,
    UiList,
    UiListSelection,
    UiSize,
    UiText,
    UiTreeView,
} from "@jsengine/engine/ui";
import type {UiTreeKey} from "@jsengine/engine/ui";
import {GalleryTreeView} from "./components";
import {GalleryTreeSystem} from "./galleryTree";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const VIEW_WIDTH = 40;
const VIEW_ROWS = 12;
const SETTLE_STEPS = 3;
const SHOWN_ROOTS = 3;
const ROOT_DEPTH = 0;
const FIRST_ROOT = 0;
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
const LAST_MOVE_FIELD = /last move (.+?) {2}\|/;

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
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, GalleryTreeSystem]);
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
});

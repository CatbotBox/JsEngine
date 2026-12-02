import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {UI_INPUT_SYSTEMS, UI_MENU_SYSTEMS, UI_POPUP_SYSTEMS, UI_TOOLTIP_SYSTEMS, UiEvents, UiFocus, UiFocusable, UiInteractable, UiLayout, UiMenuBar, UiText} from "@jsengine/engine/ui";
import {GalleryMenus} from "./components";
import {REDO_ID, UNDO_ID} from "./galleryMenuBar";
import {GalleryMenuSystem} from "./galleryMenus";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const EDIT_MENU = 1;
const REDO_ROW = 1;
const SETTLE_STEPS = 2;

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

describe("GalleryMenuSystem", () => {
    let world: World;
    let bar: Entity;
    let status: Entity;

    function press(key: Key): string[] {
        const input = world.resources.getOrCreate(Input);
        for (const event of tap(key)) input.enqueue(event);
        world.step();
        const chosen = world.resources.get(UiEvents).of("choose").map(event => event.id);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return chosen;
    }

    function redoDisabled(): boolean | undefined {
        return world.entityManager.getComponent<UiMenuBar>(bar, UiMenuBar)!.menus[EDIT_MENU].items[REDO_ROW].disabled;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_MENU_SYSTEMS, GalleryMenuSystem]);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        status = entityManager.createEntity("status", [new UiText()]);
        bar = entityManager.createEntity("bar", [new UiMenuBar(), Object.assign(new UiLayout(), {direction: "row"}), Object.assign(new GalleryMenus(), {status})]);
        const editor = entityManager.createEntity("editor", [Object.assign(new UiText(), {text: "editor"}), new UiInteractable(), new UiFocusable()]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        world.resources.getOrCreate(UiFocus).focus(editor);
        world.step();
    });

    test("Redo starts disabled, Undo enables it, and choosing Redo disables it again; the status names the last choice", () => {
        expect(redoDisabled()).toBe(true);
        press(Key.F10);
        press(Key.Right);
        press(Key.Down);
        expect(press(Key.Enter)).toEqual([UNDO_ID]);
        expect([redoDisabled(), world.entityManager.getComponent<UiText>(status, UiText)!.text]).toEqual([false, `last menu choice: ${UNDO_ID}`]);
        press(Key.F10);
        press(Key.Right);
        press(Key.Down);
        press(Key.Down);
        expect(press(Key.Enter)).toEqual([REDO_ID]);
        expect(redoDisabled()).toBe(true);
    });
});

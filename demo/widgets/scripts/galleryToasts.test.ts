import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import {Camera, ScreenSize, TextColor} from "@jsengine/engine/rendering";
import {UI_INPUT_SYSTEMS, UI_MENU_SYSTEMS, UI_POPUP_SYSTEMS, UI_TOOLTIP_SYSTEMS, UiFocus, UiFocusable, UiInteractable, UiLayout, UiMenuBar, UiText} from "@jsengine/engine/ui";
import {UI_TOAST_SYSTEMS, UiToast} from "@jsengine/engine/ui/notice";
import {GalleryMenus} from "./components";
import {GalleryMenuSystem} from "./galleryMenus";

const SCREEN_WIDTH = 80;
const SCREEN_HEIGHT = 24;
const SETTLE_STEPS = 3;
const MENUS_BEFORE_NOTIFY = 3;
const ERROR_ROW_STEPS = 3;
const LINE_BREAK = "\n";
const WORD_SEPARATOR = " ";

describe("the gallery's Notify menu (UiToast)", () => {
    let world: World;
    let toasts: EntityQuery<[typeof UiToast, typeof UiText]>;

    function press(key: Key): void {
        world.resources.getOrCreate(Input).enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        world.resources.getOrCreate(Input).enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    function shown(): {readonly text: string, readonly foreground: TextColor}[] {
        const found: {readonly text: string, readonly foreground: TextColor}[] = [];
        toasts.stream({read: {text: UiText}}).forEach(({text}) => found.push({text: text.text.split(LINE_BREAK).join(WORD_SEPARATOR), foreground: text.foreground}));
        return found;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_MENU_SYSTEMS, ...UI_TOAST_SYSTEMS, GalleryMenuSystem]);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        Object.assign(entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        const status = entityManager.createEntity("status", [new UiText()]);
        entityManager.createEntity("bar", [new UiMenuBar(), Object.assign(new UiLayout(), {direction: "row"}), Object.assign(new GalleryMenus(), {status})]);
        const editor = entityManager.createEntity("editor", [Object.assign(new UiText(), {text: "editor"}), new UiInteractable(), new UiFocusable()]);
        toasts = new EntityQuery(world, [UiToast, UiText]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        world.resources.getOrCreate(UiFocus).focus(editor);
        world.step();
    });

    test("Notify > Error Toast shows a red toast with the error text", () => {
        press(Key.F10);
        for (let menu = 0; menu < MENUS_BEFORE_NOTIFY; menu++) press(Key.Right);
        for (let row = 0; row < ERROR_ROW_STEPS; row++) press(Key.Down);
        press(Key.Enter);
        expect(shown()).toEqual([{text: "World stopped: the gallery threw on purpose, so this toast stays a little longer", foreground: TextColor.BRIGHT_RED}]);
    });
});

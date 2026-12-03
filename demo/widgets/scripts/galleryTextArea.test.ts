import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, inputMapOf, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent, InputMap, Modifiers} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {findDockStack, UI_INPUT_SYSTEMS, UiDock, UiFocus, UiSize, UiText, UiTextField} from "@jsengine/engine/ui";
import {UI_TEXT_AREA_SYSTEMS, UiTextArea} from "@jsengine/engine/ui/textArea";
import {GalleryDock, GalleryTextArea} from "./components";
import {galleryDockLayout, TEXT_AREA_PANEL} from "./galleryDockLayout";
import {galleryTextAreaStatus, GalleryTextAreaSystem} from "./galleryTextArea";
import {projectInputActionNames} from "../generated/inputActions";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const SETTLE_STEPS = 3;
const AREA_WIDTH = 30;
const AREA_ROWS = 4;
const INSPECTOR_STACK = "stack-4";
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function textAreaKeys(): InputMap {
    const unbound = Object.fromEntries(Object.values(projectInputActionNames).map(name => [name, {}]));
    return inputMapOf({...unbound, textArea: {keys: [Key.F9]}});
}

describe("galleryTextAreaStatus", () => {
    test("counts lines and characters and how often the text was committed", () => {
        expect(galleryTextAreaStatus("ab\ncd", 0)).toBe("2 lines, 5 characters, committed 0 times");
        expect(galleryTextAreaStatus("x", 1)).toBe("1 line, 1 character, committed 1 time");
    });
});

describe("the gallery's Text Area panel", () => {
    let world: World;
    let dock: Entity;
    let area: Entity;
    let status: Entity;

    function frame(...events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
    }

    function statusText(): string {
        return world.entityManager.getComponent<UiText>(status, UiText)!.text;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.resources.insert(textAreaKeys());
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_TEXT_AREA_SYSTEMS, GalleryTextAreaSystem]);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        dock = entityManager.createEntity("dock", [Object.assign(new UiDock(), {layout: galleryDockLayout()}), new GalleryDock()]);
        status = entityManager.createEntity("status", [new UiText()]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: AREA_WIDTH, height: AREA_ROWS});
        area = entityManager.createEntity("area", [new UiTextArea(), Object.assign(new UiTextField(), {text: "one", selectOnFocus: false}), size, Object.assign(new GalleryTextArea(), {status})]);
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    });

    test("F9 opens the Text Area panel as a tab beside the Inspector and closes it again", () => {
        const inspectorStack = (): readonly string[] => findDockStack(world.entityManager.getComponent<UiDock>(dock, UiDock)!.layout, INSPECTOR_STACK)?.panels ?? [];
        const shown = [inspectorStack().includes(TEXT_AREA_PANEL)];
        frame(...tap(Key.F9));
        shown.push(inspectorStack().includes(TEXT_AREA_PANEL));
        frame(...tap(Key.F9));
        shown.push(inspectorStack().includes(TEXT_AREA_PANEL));
        expect(shown).toEqual([false, true, false]);
    });

    test("the status line follows the text and counts each commit", () => {
        expect(statusText()).toBe("1 line, 3 characters, committed 0 times");
        world.resources.getOrCreate(UiFocus).focus(area);
        frame();
        frame(...tap(Key.Enter), {type: "text", text: "t"});
        expect(statusText()).toBe("2 lines, 5 characters, committed 0 times");
        frame(...tap(Key.Enter, CTRL));
        expect(statusText()).toBe("2 lines, 5 characters, committed 1 time");
    });
});

import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, NULL_ENTITY, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {InputEvent, Modifiers} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {menuItem, openUiContextMenu, UI_INPUT_SYSTEMS, UI_MENU_SYSTEMS, UI_MODAL_SYSTEMS, UI_POPUP_SYSTEMS, UiEvents, UiFocus, UiFocusable, UiFocusScope, UiInteractable, UiLayout, UiModal, UiShortcut, UiSize, UiText, UiWorldView} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {PLAY_COMMAND_ID, PLAY_SHORTCUT} from "../../model/playModeRules";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppGameInputSystem} from "./gameInput";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const VIEW_LEFT = 2;
const VIEW_WIDTH = 20;
const VIEW_HEIGHT = 10;
const FOCUS_IN: InputEvent = {type: "focus", focused: true};
const FOCUS_OUT: InputEvent = {type: "focus", focused: false};
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const FILL = 1;
const MENU_X = 10;
const MENU_Y = 4;
const SETTLE_STEPS = 2;

function press(x: number, y: number): InputEvent[] {
    return [{type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS}, {type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS}];
}

function key(pressed: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent {
    return {type: "keyDown", key: pressed, repeat: false, ...modifiers};
}

function release(released: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent {
    return {type: "keyUp", key: released, ...modifiers};
}

describe("EditorAppGameInputSystem (input to the project's world while the Game view has focus)", () => {
    let world: World;
    let session: FakeProjectWorldSession;
    let view: Entity;
    let other: Entity;

    function frame(...events: InputEvent[]): InputEvent[] {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        const sentBefore = session.sentInput.length;
        world.step();
        return session.sentInput.slice(sentBefore);
    }

    function shortcutsFired(): number {
        return world.resources.get(UiEvents).of("shortcut").length;
    }

    function focused(): Entity {
        return world.resources.getOrCreate(UiFocus).focused;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, EditorAppGameInputSystem]);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        session = new FakeProjectWorldSession("cells");
        session.frames.show(VIEW_WIDTH, VIEW_HEIGHT);
        world.resources.getOrCreate(EditorAppProject).session = session;
        const root = entityManager.createEntity("root", [
            Object.assign(new UiLayout(), {direction: "row", align: "start", paddingLeft: VIEW_LEFT}),
            Object.assign(new UiShortcut(), {chord: PLAY_SHORTCUT, name: PLAY_COMMAND_ID}),
        ]);
        view = entityManager.createEntity("gameView", [
            new Parent(root),
            Object.assign(new UiSize(), {widthMode: "fixed", width: VIEW_WIDTH, heightMode: "fixed", height: VIEW_HEIGHT}),
            Object.assign(new UiWorldView(), {source: session.frames}),
            Object.assign(new UiInteractable(), {click: false, wheel: true}),
            new UiFocusable(),
            new UiFocusScope(),
            new EditorAppGameView(),
        ]);
        other = entityManager.createEntity("other", [new Parent(root), Object.assign(new UiText(), {text: "other"}), new UiInteractable(), new UiFocusable()]);
        frame();
    });

    test("a click on the Game view focuses it and is sent mapped into the project's cells, after a focus event", () => {
        expect(frame(...press(7, 3))).toEqual([FOCUS_IN, ...press(5, 3)]);
        expect(focused()).toBe(view);
    });

    test("while it has focus, keys go to the project and no editor shortcut fires; without focus the shortcut fires and the project gets nothing", () => {
        expect(frame(key(Key.P, CTRL), release(Key.P, CTRL))).toEqual([]);
        expect(shortcutsFired()).toBe(1);
        frame(...press(7, 3));
        expect(frame(key(Key.P, CTRL), key(Key.A))).toEqual([key(Key.P, CTRL), key(Key.A)]);
        expect(shortcutsFired()).toBe(0);
    });

    test("Tab and Escape reach the project and keep the focus in the Game view", () => {
        frame(...press(7, 3));
        expect(frame(key(Key.Tab), key(Key.Escape))).toEqual([key(Key.Tab), key(Key.Escape)]);
        expect(focused()).toBe(view);
    });

    test("a click elsewhere returns focus to the editor: the project is told it lost focus and gets neither that click nor later keys", () => {
        frame(...press(7, 3));
        expect(frame(...press(VIEW_LEFT + VIEW_WIDTH + 1, 0))).toEqual([FOCUS_OUT]);
        expect(focused()).toBe(other);
        expect(frame(key(Key.A))).toEqual([]);
    });

    test("entering play mode moves focus to the Game view, like the DOM editor", () => {
        expect(focused()).toBe(NULL_ENTITY);
        world.resources.getOrCreate(EditorAppProject).receive({kind: "modeChanged", mode: "play", gameplayTicks: 0});
        expect(frame()).toEqual([FOCUS_IN]);
        expect(focused()).toBe(view);
    });
});

describe("menus and dialogs over the Game view take the pointer from the project", () => {
    let world: World;
    let session: FakeProjectWorldSession;
    let owner: Entity;

    function pressesSent(...events: InputEvent[]): InputEvent[] {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        const sentBefore = session.sentInput.length;
        world.step();
        return session.sentInput.slice(sentBefore).filter(event => event.type === "pointerDown");
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_MENU_SYSTEMS, ...UI_MODAL_SYSTEMS, EditorAppGameInputSystem]);
        const entityManager = world.entityManager;
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        session = new FakeProjectWorldSession("cells");
        session.frames.show(SCREEN_WIDTH, SCREEN_HEIGHT);
        world.resources.getOrCreate(EditorAppProject).session = session;
        const root = entityManager.createEntity("root", [new UiLayout()]);
        owner = entityManager.createEntity("gameView", [
            new Parent(root),
            Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fill", height: FILL}),
            Object.assign(new UiWorldView(), {source: session.frames}),
            Object.assign(new UiInteractable(), {click: false, wheel: true}),
            new UiFocusable(),
            new UiFocusScope(),
            new EditorAppGameView(),
        ]);
        world.step();
    });

    test("a click on an open context menu over the view reaches only the menu; a click on the view beside it reaches the project", () => {
        openUiContextMenu(world, owner, [menuItem("copy", "Copy"), menuItem("paste", "Paste")], MENU_X, MENU_Y);
        settle();
        expect(pressesSent(...press(MENU_X + 1, MENU_Y + 1))).toEqual([]);
        expect(pressesSent(...press(MENU_X - 1, MENU_Y))).toEqual([press(MENU_X - 1, MENU_Y)[0]]);
    });

    test("an open dialog covers the whole view, so the project gets no click anywhere until it closes", () => {
        const modal = world.entityManager.createEntity("dialog", [new UiModal()]);
        settle();
        expect([pressesSent(...press(1, 1)), pressesSent(...press(SCREEN_WIDTH - 1, SCREEN_HEIGHT - 1))]).toEqual([[], []]);
        world.entityManager.destroyEntity(modal);
        settle();
        expect(pressesSent(...press(1, 1))).toEqual([press(1, 1)[0]]);
    });
});

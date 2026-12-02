import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiEvents} from "./uiEvents";
import {UiFocus} from "./uiFocus";
import {UiFocusable} from "./uiFocusable";
import {UiInteractable} from "./uiInteractable";
import {UiKeyHandlers} from "./uiKeyHandlers";
import type {UiKeyHandler} from "./uiKeyHandlers";
import {UiLayout} from "../node/uiLayout";
import {UI_INPUT_SYSTEMS} from "./uiInputSystems";
import {UiShortcut} from "./uiShortcut";
import {UiText} from "../node/uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const CTRL_SHIFT: Modifiers = {...NO_MODIFIERS, ctrl: true, shift: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};

interface Interest {
    readonly click?: boolean;
    readonly keys?: boolean;
    readonly disabled?: boolean;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function interactable({click = false, keys = false, disabled = false}: Interest): UiInteractable {
    const component = new UiInteractable();
    component.click = click;
    component.keys = keys;
    component.disabled = disabled;
    return component;
}

function shortcut(chord: string, name: string): UiShortcut {
    const component = new UiShortcut();
    component.chord = chord;
    component.name = name;
    return component;
}

function label(value: string): UiText {
    const text = new UiText();
    text.text = value;
    return text;
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

describe("UiKeyboardSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events
            .filter(event => event.type !== "focus" && event.type !== "blur")
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}`);
    }

    function node(name: string, components: readonly Component[], children: readonly Entity[] = []): Entity {
        const entity = entityManager.createEntity(name, [label(name), new UiLayout(), ...components]);
        if (children.length > 0) attach(entityManager, entity, children);
        return entity;
    }

    function root(name: string, children: readonly Entity[], components: readonly Component[] = []): Entity {
        return node(name, components, children);
    }

    function focusOn(entity: Entity): void {
        world.resources.getOrCreate(UiFocus).focus(entity);
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, UI_INPUT_SYSTEMS);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("Enter or Space on a focused clickable clicks it with the left button and keeps the keys from the game", () => {
        input.useInputMap(inputMapOf({start: {keys: [Key.Enter]}, bomb: {keys: [Key.Space]}}));
        const start = input.action("start"), bomb = input.action("bomb");
        const ok = node("ok", [interactable({click: true}), new UiFocusable()]);
        root("root", [ok]);
        world.step();
        focusOn(ok);
        expect(frame(tap(Key.Enter))).toEqual(["click ok"]);
        expect([world.resources.get(UiEvents).clicked(ok, PointerButton.Left), input.keyboardClaimed, input.actionPressed(start)]).toEqual([true, true, false]);
        expect(frame(tap(Key.Space))).toEqual(["click ok"]);
        expect(input.actionPressed(bomb)).toBe(false);
        expect(frame(tap(Key.Enter, SHIFT))).toEqual([]);
        expect([input.keyboardClaimed, input.actionPressed(start)]).toEqual([false, true]);
    });

    test("a key goes to the focused node and bubbles to the nearest enabled ancestor that accepts keys, with its modifiers", () => {
        const field = node("field", [interactable({click: true}), new UiFocusable()]);
        const editor = node("editor", [interactable({keys: true, click: false})], [field]);
        const offEditor = node("offEditor", [interactable({keys: true, disabled: true})], [editor]);
        root("root", [offEditor]);
        world.step();
        focusOn(field);
        expect(frame(tap(Key.Z, CTRL))).toEqual(["keyDown editor"]);
        const keyDown = world.resources.get(UiEvents).of("keyDown")[0];
        expect([keyDown.key, keyDown.ctrl, keyDown.shift, keyDown.repeat, entityManager.nameOf(keyDown.origin)]).toEqual([Key.Z, true, false, false, "field"]);
        expect([input.keyboardClaimed, input.keyPressed(Key.Z)]).toEqual([true, false]);
        component(entityManager, editor, UiInteractable).keys = false;
        expect(frame(tap(Key.Z, CTRL))).toEqual([]);
        expect(input.keyboardClaimed).toBe(false);
    });

    test("a key no node accepts is not claimed and reaches the game, and with nothing focused only global shortcuts act", () => {
        const button = node("button", [interactable({click: true}), new UiFocusable()]);
        root("root", [button]);
        world.step();
        expect(frame(tap(Key.Enter))).toEqual([]);
        focusOn(button);
        expect(frame(tap(Key.Escape))).toEqual([]);
        expect([input.keyboardClaimed, input.keyPressed(Key.Escape)]).toEqual([false, true]);
    });

    test("a shortcut fires while focus is inside its subtree, nearest first, and matches its modifiers exactly", () => {
        const inner = node("inner", [interactable({click: true}), new UiFocusable()]);
        const panel = node("panel", [shortcut("ctrl+s", "savePanel")], [inner]);
        const outer = node("outer", [shortcut("Ctrl+S", "saveAll")], [panel]);
        const elsewhere = node("elsewhere", [interactable({click: true}), new UiFocusable()]);
        root("root", [outer, elsewhere]);
        world.step();
        focusOn(inner);
        expect(frame(tap(Key.S, CTRL))).toEqual(["shortcut panel"]);
        expect(world.resources.get(UiEvents).of("shortcut")[0].name).toBe("savePanel");
        expect(input.keyboardClaimed).toBe(true);
        expect(frame(tap(Key.S, CTRL_SHIFT))).toEqual([]);
        focusOn(elsewhere);
        expect(frame(tap(Key.S, CTRL))).toEqual([]);
        expect(input.keyboardClaimed).toBe(false);
    });

    test("a shortcut on a root is global: with nothing focused the topmost root answers, and the focus path still comes first", () => {
        const button = node("button", [interactable({click: true}), new UiFocusable()]);
        root("hud", [button], [shortcut("f5", "refresh")]);
        root("overlay", [node("tip", [])], [shortcut("F5", "overlayRefresh")]);
        world.step();
        expect(frame(tap(Key.F5))).toEqual(["shortcut overlay"]);
        focusOn(button);
        expect(frame(tap(Key.F5))).toEqual(["shortcut hud"]);
    });

    test("a registered key handler takes the keys it claims ahead of the focus path, and keys it declines or keys after its removal route as before", () => {
        const editor = node("editor", [interactable({keys: true, click: false}), new UiFocusable()]);
        root("root", [editor]);
        world.step();
        focusOn(editor);
        const handled: string[] = [];
        const handler: UiKeyHandler = {
            keyDown: (event, focused) => {
                if (event.key !== Key.Up) return false;
                handled.push(`${event.key} ${entityManager.nameOf(focused)}`);
                return true;
            },
        };
        const handlers = world.resources.getOrCreate(UiKeyHandlers);
        handlers.add(handler);
        expect([frame(tap(Key.Up)), input.keyboardClaimed, handled]).toEqual([[], true, [`${Key.Up} editor`]]);
        expect(frame(tap(Key.Down))).toEqual(["keyDown editor"]);
        handlers.remove(handler);
        expect([frame(tap(Key.Up)), handled.length]).toEqual([["keyDown editor"], 1]);
    });

    test("within a band the handler whose owner holds focus most deeply asks first, and handlers without a focused owner keep their places", () => {
        const editor = node("editor", [interactable({keys: true, click: false}), new UiFocusable()]);
        const panel = node("panel", [], [editor]);
        const page = root("page", [panel]);
        world.step();
        focusOn(editor);
        const asked: string[] = [];
        const handler = (name: string, owner: Entity | undefined): UiKeyHandler => ({
            keyDown: () => {
                asked.push(name);
                return false;
            },
            ...(owner === undefined ? {} : {ownerOf: () => owner}),
        });
        const handlers = world.resources.getOrCreate(UiKeyHandlers);
        for (const added of [handler("first", undefined), handler("page", page), handler("elsewhere", NULL_ENTITY), handler("panel", panel), handler("last", undefined), handler("editor", editor)]) {
            handlers.addAfterTextField(added);
        }
        frame(tap(Key.Up));
        expect(asked).toEqual(["first", "editor", "elsewhere", "panel", "last", "page"]);
    });

    test("a key handler that takes typed text claims the keyboard, and text it declines is left unclaimed", () => {
        const picker = node("picker", [interactable({keys: true, click: false}), new UiFocusable()]);
        root("root", [picker]);
        world.step();
        focusOn(picker);
        const typed: string[] = [];
        const handler: UiKeyHandler = {
            keyDown: () => false,
            typed: (text, focused) => {
                if (text !== "p") return false;
                typed.push(`${text} ${entityManager.nameOf(focused)}`);
                return true;
            },
        };
        world.resources.getOrCreate(UiKeyHandlers).add(handler);
        expect([frame([{type: "text", text: "p"}]), input.keyboardClaimed, typed]).toEqual([[], true, ["p picker"]]);
        expect([frame([{type: "text", text: "q"}]), input.keyboardClaimed, typed.length]).toEqual([[], false, 1]);
    });

    test("Tab is left to focus traversal and never routed as a key", () => {
        const editor = node("editor", [interactable({keys: true, click: false}), new UiFocusable()]);
        root("root", [editor]);
        world.step();
        focusOn(editor);
        expect(frame(tap(Key.Tab))).toEqual([]);
        expect(frame(tap(Key.Tab, CTRL))).toEqual(["keyDown editor"]);
    });
});

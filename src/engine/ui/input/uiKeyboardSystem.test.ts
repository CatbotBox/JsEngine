import {beforeEach, describe, expect, test} from "../../testing/harness";
import {keyDown, keyUp, REPEATED} from "../../testing/inputEvents";
import {attachChildren, componentOf, createUiTestWorld, CTRL, CTRL_SHIFT, focusOn, labelled, SHIFT, stepWith, tapKey} from "../../testing/uiTestRig";
import {NULL_ENTITY} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import type {InputEvent} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {UiEvents} from "./uiEvents";
import {UiFocusable} from "./uiFocusable";
import {UiInteractable} from "./uiInteractable";
import {UiKeyHandlers} from "./uiKeyHandlers";
import type {UiKeyHandler} from "./uiKeyHandlers";
import {UiLayout} from "../node/uiLayout";
import {UI_INPUT_SYSTEMS} from "./uiInputSystems";
import {UiShortcut} from "./uiShortcut";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;

interface Interest {
    readonly click?: boolean;
    readonly keys?: boolean;
    readonly disabled?: boolean;
}

function interactable(interest: Interest): UiInteractable {
    return Object.assign(new UiInteractable(), {click: false}, interest);
}

function shortcut(chord: string, name: string): UiShortcut {
    return Object.assign(new UiShortcut(), {chord, name});
}

describe("UiKeyboardSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return world.resources.get(UiEvents).events
            .filter(event => event.type !== "focus" && event.type !== "blur")
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}`);
    }

    function node(name: string, components: readonly Component[], children: readonly Entity[] = []): Entity {
        const entity = entityManager.createEntity(name, [labelled(name), new UiLayout(), ...components]);
        if (children.length > 0) attachChildren(entityManager, entity, children);
        return entity;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld(UI_INPUT_SYSTEMS, SCREEN_WIDTH, SCREEN_HEIGHT));
        input = world.resources.getOrCreate(Input);
    });

    test("Enter or Space on a focused clickable clicks it with the left button and keeps the keys from the game", () => {
        input.useInputMap(inputMapOf({start: {keys: [Key.Enter]}, bomb: {keys: [Key.Space]}}));
        const start = input.action("start"), bomb = input.action("bomb");
        const ok = node("ok", [interactable({click: true}), new UiFocusable()]);
        node("root", [], [ok]);
        world.step();
        focusOn(world, ok);
        expect(frame(tapKey(Key.Enter))).toEqual(["click ok"]);
        expect([world.resources.get(UiEvents).clicked(ok, PointerButton.Left), input.keyboardClaimed, input.actionPressed(start)]).toEqual([true, true, false]);
        expect(frame(tapKey(Key.Space))).toEqual(["click ok"]);
        expect(input.actionPressed(bomb)).toBe(false);
        expect(frame(tapKey(Key.Enter, SHIFT))).toEqual([]);
        expect([input.keyboardClaimed, input.actionPressed(start)]).toEqual([false, true]);
    });

    test("a held Enter or Space clicks once, also when the focus moves on, and its repeats stay with the UI", () => {
        const first = node("first", [interactable({click: true}), new UiFocusable()]), second = node("second", [interactable({click: true}), new UiFocusable()]);
        node("root", [], [first, second]);
        world.step();
        for (const key of [Key.Enter, Key.Space]) {
            focusOn(world, first);
            expect([frame([keyDown(key)]), frame([keyDown(key, REPEATED)]), input.keyboardClaimed]).toEqual([["click first"], [], true]);
            focusOn(world, second);
            expect([frame([keyDown(key, REPEATED)]), frame([keyUp(key), keyDown(key)]), frame([keyUp(key)])]).toEqual([[], ["click second"], []]);
        }
    });

    test("a key goes to the focused node and bubbles to the nearest enabled ancestor that accepts keys, with its modifiers", () => {
        const field = node("field", [interactable({click: true}), new UiFocusable()]);
        const editor = node("editor", [interactable({keys: true, click: false})], [field]);
        const offEditor = node("offEditor", [interactable({keys: true, disabled: true})], [editor]);
        node("root", [], [offEditor]);
        world.step();
        focusOn(world, field);
        expect(frame(tapKey(Key.Z, CTRL))).toEqual(["keyDown editor"]);
        const keyDown = world.resources.get(UiEvents).of("keyDown")[0];
        expect([keyDown.key, keyDown.ctrl, keyDown.shift, keyDown.repeat, entityManager.nameOf(keyDown.origin)]).toEqual([Key.Z, true, false, false, "field"]);
        expect([input.keyboardClaimed, input.keyPressed(Key.Z)]).toEqual([true, false]);
        componentOf(entityManager, editor, UiInteractable).keys = false;
        expect(frame(tapKey(Key.Z, CTRL))).toEqual([]);
        expect(input.keyboardClaimed).toBe(false);
    });

    test("a key no node accepts is not claimed and reaches the game, and with nothing focused only global shortcuts act", () => {
        const button = node("button", [interactable({click: true}), new UiFocusable()]);
        node("root", [], [button]);
        world.step();
        expect(frame(tapKey(Key.Enter))).toEqual([]);
        focusOn(world, button);
        expect(frame(tapKey(Key.Escape))).toEqual([]);
        expect([input.keyboardClaimed, input.keyPressed(Key.Escape)]).toEqual([false, true]);
    });

    test("a shortcut fires while focus is inside its subtree, nearest first, and matches its modifiers exactly", () => {
        const inner = node("inner", [interactable({click: true}), new UiFocusable()]);
        const panel = node("panel", [shortcut("ctrl+s", "savePanel")], [inner]);
        const outer = node("outer", [shortcut("Ctrl+S", "saveAll")], [panel]);
        const elsewhere = node("elsewhere", [interactable({click: true}), new UiFocusable()]);
        node("root", [], [outer, elsewhere]);
        world.step();
        focusOn(world, inner);
        expect(frame(tapKey(Key.S, CTRL))).toEqual(["shortcut panel"]);
        expect(world.resources.get(UiEvents).of("shortcut")[0].name).toBe("savePanel");
        expect(input.keyboardClaimed).toBe(true);
        expect(frame(tapKey(Key.S, CTRL_SHIFT))).toEqual([]);
        focusOn(world, elsewhere);
        expect(frame(tapKey(Key.S, CTRL))).toEqual([]);
        expect(input.keyboardClaimed).toBe(false);
    });

    test("a shortcut on a root is global: with nothing focused the topmost root answers, and the focus path still comes first", () => {
        const button = node("button", [interactable({click: true}), new UiFocusable()]);
        node("hud", [shortcut("f5", "refresh")], [button]);
        node("overlay", [shortcut("F5", "overlayRefresh")], [node("tip", [])]);
        world.step();
        expect(frame(tapKey(Key.F5))).toEqual(["shortcut overlay"]);
        focusOn(world, button);
        expect(frame(tapKey(Key.F5))).toEqual(["shortcut hud"]);
    });

    test("a registered key handler takes the keys it claims ahead of the focus path, and keys it declines or keys after its removal route as before", () => {
        const editor = node("editor", [interactable({keys: true, click: false}), new UiFocusable()]);
        node("root", [], [editor]);
        world.step();
        focusOn(world, editor);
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
        expect([frame(tapKey(Key.Up)), input.keyboardClaimed, handled]).toEqual([[], true, [`${Key.Up} editor`]]);
        expect(frame(tapKey(Key.Down))).toEqual(["keyDown editor"]);
        handlers.remove(handler);
        expect([frame(tapKey(Key.Up)), handled.length]).toEqual([["keyDown editor"], 1]);
    });

    test("within a band the handler whose owner holds focus most deeply asks first, and handlers without a focused owner keep their places", () => {
        const editor = node("editor", [interactable({keys: true, click: false}), new UiFocusable()]);
        const panel = node("panel", [], [editor]);
        const page = node("page", [], [panel]);
        world.step();
        focusOn(world, editor);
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
        frame(tapKey(Key.Up));
        expect(asked).toEqual(["first", "editor", "elsewhere", "panel", "last", "page"]);
    });

    test("a key handler that takes typed text claims the keyboard, and text it declines is left unclaimed", () => {
        const picker = node("picker", [interactable({keys: true, click: false}), new UiFocusable()]);
        node("root", [], [picker]);
        world.step();
        focusOn(world, picker);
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
        node("root", [], [editor]);
        world.step();
        focusOn(world, editor);
        expect(frame(tapKey(Key.Tab))).toEqual([]);
        expect(frame(tapKey(Key.Tab, CTRL))).toEqual(["keyDown editor"]);
    });
});

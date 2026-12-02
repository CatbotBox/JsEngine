import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {contextMenuOn, UiContextMenuKeys} from "./uiContextMenuKeys";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const CTRL_SHIFT: Modifiers = {...NO_MODIFIERS, ctrl: true, shift: true};
const PADDING_LEFT = 3;
const PADDING_TOP = 2;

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

function interactable({click = false, keys = false, disabled = false}: Interest): UiInteractable {
    return Object.assign(new UiInteractable(), {click, keys, disabled});
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

describe("UiContextMenuKeys", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let contextMenuKeys: UiContextMenuKeys;

    function frame(events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events
            .filter(event => event.type !== "focus" && event.type !== "blur")
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}`);
    }

    function node(name: string, components: readonly Component[], children: readonly Entity[] = []): Entity {
        const entity = entityManager.createEntity(name, [Object.assign(new UiText(), {text: name}), new UiLayout(), ...components]);
        if (children.length === 0) return entity;
        entityManager.addComponent(entity, new Children(...children));
        for (const child of children) entityManager.addComponent(child, new Parent(entity));
        return entity;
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
        Object.assign(component(entityManager, camera, ScreenSize), {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        contextMenuKeys = new UiContextMenuKeys(world);
        world.resources.getOrCreate(UiKeyHandlers).add(contextMenuKeys);
    });

    test("Shift+F10 or the context menu key asks the nearest clickable on the focus path for a context menu at the focused node's bottom-left, once per press, and nothing else sees the key", () => {
        const item = node("item", [interactable({keys: true}), new UiFocusable()]);
        const list = node("list", [interactable({click: true, keys: true})], [item]);
        const top = node("root", [], [list]);
        Object.assign(component(entityManager, top, UiLayout), {paddingLeft: PADDING_LEFT, paddingTop: PADDING_TOP});
        world.step();
        focusOn(item);
        const rect = component(entityManager, item, UiRect);
        expect(frame(tap(Key.F10, SHIFT))).toEqual(["contextMenu list"]);
        const request = contextMenuOn(world.resources.get(UiEvents), list)!;
        expect([request.x, request.y, entityManager.nameOf(request.origin), input.keyboardClaimed]).toEqual([rect.x, rect.y + rect.height, "item", true]);
        expect(rect.x).toBeGreaterThan(0);
        expect(frame(tap(Key.ContextMenu))).toEqual(["contextMenu list"]);
        expect(frame(tap(Key.ContextMenu, SHIFT))).toEqual(["contextMenu list"]);
        const held = tap(Key.ContextMenu);
        expect(frame([held[0]])).toEqual(["contextMenu list"]);
        expect([frame([{type: "keyDown", key: Key.ContextMenu, repeat: true, ...NO_MODIFIERS}]), input.keyboardClaimed]).toEqual([[], true]);
        frame([held[1]]);
        expect(frame(tap(Key.F10))).toEqual(["keyDown item"]);
        expect(frame(tap(Key.F10, CTRL_SHIFT))).toEqual(["keyDown item"]);
    });

    test("with no enabled clickable on the focus path the request is an ordinary key", () => {
        const editor = node("editor", [interactable({keys: true}), new UiFocusable()]);
        const field = node("field", [new UiFocusable()]);
        const off = node("off", [interactable({click: true, disabled: true})], [field]);
        node("root", [], [editor, off]);
        world.step();
        focusOn(editor);
        expect(frame(tap(Key.F10, SHIFT))).toEqual(["keyDown editor"]);
        focusOn(field);
        expect([frame(tap(Key.ContextMenu)), input.keyboardClaimed]).toEqual([[], false]);
    });

    test("a focused text field leaves the request to a clickable ancestor, and keeps the key when none holds it", () => {
        const nested = entityManager.createEntity("nested", [new UiTextField()]);
        const row = node("row", [interactable({click: true})], [nested]);
        const loose = entityManager.createEntity("loose", [new UiTextField()]);
        node("root", [], [row, loose]);
        world.step();
        focusOn(nested);
        expect(frame(tap(Key.F10, SHIFT))).toEqual(["contextMenu row"]);
        focusOn(loose);
        expect([frame(tap(Key.F10, SHIFT)), input.keyboardClaimed]).toEqual([[], true]);
    });

    test("a key handler registered ahead of it can take the request first", () => {
        const handlers = world.resources.get(UiKeyHandlers);
        const first: UiKeyHandler = {keyDown: event => event.key === Key.ContextMenu};
        handlers.remove(contextMenuKeys);
        handlers.add(first);
        handlers.add(contextMenuKeys);
        const list = node("list", [interactable({click: true}), new UiFocusable()]);
        node("root", [], [list]);
        world.step();
        focusOn(list);
        expect([frame(tap(Key.ContextMenu)), input.keyboardClaimed]).toEqual([[], true]);
        expect(frame(tap(Key.F10, SHIFT))).toEqual(["contextMenu list"]);
    });

    test("without the handler registered, Shift+F10 is an ordinary key", () => {
        world.resources.get(UiKeyHandlers).remove(contextMenuKeys);
        const list = node("list", [interactable({click: true, keys: true}), new UiFocusable()]);
        node("root", [], [list]);
        world.step();
        focusOn(list);
        expect(frame(tap(Key.F10, SHIFT))).toEqual(["keyDown list"]);
    });
});

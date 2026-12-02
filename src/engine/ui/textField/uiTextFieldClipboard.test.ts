import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import {Key, keyForCharacter} from "../../input/key";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiClipboard} from "../input/uiClipboard";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiHost} from "../node/uiHost";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "./uiTextField";
import {fieldEditing} from "./uiTextFieldEditing";
import {UiTextFieldState} from "./uiTextFieldState";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const FIELD_WIDTH = 10;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const CTRL_SHIFT: Modifiers = {...NO_MODIFIERS, ctrl: true, shift: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const NATIVE_CLIPBOARD_EVENTS = true;
const FIELD_EVENT_TYPES: ReadonlySet<string> = new Set(["change", "submit", "cancel"]);

interface FieldOptions {
    readonly text?: string;
    readonly selectOnFocus?: boolean;
    readonly maxLength?: number;
    readonly extra?: readonly Component[];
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

function fixedWidth(width: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    return size;
}

function key(pressed: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key: pressed, repeat: false, ...modifiers}, {type: "keyUp", key: pressed, ...modifiers}];
}

function typing(text: string): InputEvent[] {
    const events: InputEvent[] = [];
    for (const character of text) {
        const typedKey = keyForCharacter(character);
        if (typedKey !== undefined) events.push({type: "keyDown", key: typedKey.key, repeat: false, ...NO_MODIFIERS, shift: typedKey.shift});
        events.push({type: "text", text: character});
    }
    return events;
}

function pasting(text: string): InputEvent {
    return {type: "paste", text};
}

const CUT: InputEvent = {type: "clipboard", command: "cut"};

describe("text field clipboard", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events
            .filter(event => FIELD_EVENT_TYPES.has(event.type))
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}`);
    }

    function field(name: string, options: FieldOptions = {}): Entity {
        const textField = new UiTextField();
        textField.text = options.text ?? "";
        textField.selectOnFocus = options.selectOnFocus ?? textField.selectOnFocus;
        textField.maxLength = options.maxLength ?? textField.maxLength;
        return entityManager.createEntity(name, [textField, fixedWidth(FIELD_WIDTH), ...(options.extra ?? [])]);
    }

    function rootWith(children: readonly Entity[]): Entity {
        const layout = new UiLayout();
        layout.align = "start";
        const entity = entityManager.createEntity("root", [layout]);
        attach(entityManager, entity, children);
        world.step();
        return entity;
    }

    function textOf(entity: Entity): string {
        return component(entityManager, entity, UiTextField).text;
    }

    function selectionOf(entity: Entity): [number, number] {
        const editing = fieldEditing(component(entityManager, entity, UiTextFieldState));
        return [editing.anchor, editing.caret];
    }

    function focusOn(entity: Entity): void {
        world.resources.get(UiFocus).focus(entity);
        world.step();
    }

    function blur(): void {
        world.resources.get(UiFocus).blur();
        world.step();
    }

    function hostedBy(host: MemoryUiHost): MemoryUiHost {
        world.resources.insert(new UiHost(host));
        return host;
    }

    function clipboardText(): string {
        return world.resources.getOrCreate(UiClipboard).text;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, UI_INPUT_SYSTEMS);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("with no host, Ctrl+C copies the selection into the world's clipboard and Ctrl+V pastes it into another field", () => {
        input.useInputMap(inputMapOf({quit: {chords: [{key: Key.C, ctrl: true}]}}));
        const quit = input.action("quit");
        const from = field("from", {text: "hello"});
        const to = field("to", {text: "ab", selectOnFocus: false});
        rootWith([from, to]);
        focusOn(from);
        expect(frame(...key(Key.C, CTRL))).toEqual([]);
        expect([clipboardText(), input.keyboardClaimed, input.actionPressed(quit), textOf(from)]).toEqual(["hello", true, false, "hello"]);
        focusOn(to);
        expect(frame(...key(Key.V, CTRL))).toEqual(["change to"]);
        expect([textOf(to), selectionOf(to), input.keyboardClaimed]).toEqual(["abhello", [7, 7], true]);
    });

    test("Ctrl+X cuts the selection as one undo step with a change event, and Ctrl+C or Ctrl+X without a selection are not claimed", () => {
        const name = field("name", {text: "one two", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        frame(...key(Key.Left, CTRL_SHIFT));
        expect(frame(...key(Key.X, CTRL))).toEqual(["change name"]);
        expect([textOf(name), clipboardText(), input.keyboardClaimed]).toEqual(["one ", "two", true]);
        frame(...key(Key.C, CTRL));
        expect(input.keyboardClaimed).toBe(false);
        frame(...key(Key.X, CTRL));
        expect([input.keyboardClaimed, textOf(name)]).toEqual([false, "one "]);
        frame(...key(Key.Z, CTRL));
        expect(textOf(name)).toBe("one two");
    });

    test("Ctrl+V is claimed whenever an editable field is focused, even with an empty clipboard; Ctrl+Shift+V is not handled", () => {
        const name = field("name", {text: "x"});
        rootWith([name]);
        focusOn(name);
        expect(frame(...key(Key.V, CTRL))).toEqual([]);
        expect([textOf(name), input.keyboardClaimed]).toEqual(["x", true]);
        frame(...key(Key.V, CTRL_SHIFT));
        expect(input.keyboardClaimed).toBe(false);
    });

    test("a host without native clipboard events gets every copy and cut through writeText and never a copy text", () => {
        const host = hostedBy(new MemoryUiHost());
        const name = field("name", {text: "abc"});
        rootWith([name]);
        focusOn(name);
        frame(...key(Key.C, CTRL));
        frame(...key(Key.Right), ...key(Key.Left, SHIFT), ...key(Key.X, CTRL));
        expect([host.writtenTexts, host.copyTexts, textOf(name), clipboardText()]).toEqual([["abc", "c"], [], "ab", "c"]);
        frame(...key(Key.V, CTRL));
        expect(textOf(name)).toBe("abc");
    });

    test("with native clipboard events Ctrl+C, Ctrl+X and Ctrl+V are only claimed; the host's paste and cut events edit the field", () => {
        const host = hostedBy(new MemoryUiHost({nativeClipboardEvents: NATIVE_CLIPBOARD_EVENTS}));
        const name = field("name", {text: "abc"});
        rootWith([name]);
        focusOn(name);
        expect(frame(...key(Key.C, CTRL), ...key(Key.X, CTRL), ...key(Key.V, CTRL))).toEqual([]);
        expect([textOf(name), clipboardText(), host.writtenTexts, input.keyboardClaimed]).toEqual(["abc", "", [], true]);
        expect(frame(CUT)).toEqual(["change name"]);
        expect([textOf(name), input.keyboardClaimed]).toEqual(["", true]);
        expect(frame(pasting("xyz"))).toEqual(["change name"]);
        expect([textOf(name), selectionOf(name), input.keyboardClaimed]).toEqual(["xyz", [3, 3], true]);
        frame(...key(Key.C, CTRL));
        expect(input.keyboardClaimed).toBe(false);
    });

    test("with native clipboard events the focused field's selection is pushed as copy text whenever it changes, and emptied on blur", () => {
        const host = hostedBy(new MemoryUiHost({nativeClipboardEvents: NATIVE_CLIPBOARD_EVENTS}));
        const name = field("name", {text: "hello"});
        rootWith([name]);
        focusOn(name);
        expect(host.copyTexts).toEqual(["hello"]);
        frame(...key(Key.Left, SHIFT));
        frame();
        expect(host.copyTexts).toEqual(["hello", "hell"]);
        frame(...key(Key.End));
        expect(host.copyTexts).toEqual(["hello", "hell", ""]);
        frame(...key(Key.A, CTRL));
        blur();
        expect(host.copyTexts).toEqual(["hello", "hell", "", "hello", ""]);
    });

    test("a paste goes through the insert rules as its own undo step, never merged with the typing around it", () => {
        const name = field("name", {maxLength: 6});
        rootWith([name]);
        focusOn(name);
        frame(...typing("ab"), pasting("X\n\ty"), ...typing("cdef"));
        expect(textOf(name)).toBe("abXycd");
        frame(...key(Key.Z, CTRL));
        expect(textOf(name)).toBe("abXy");
        frame(...key(Key.Z, CTRL));
        expect(textOf(name)).toBe("ab");
        frame(pasting("Q"), ...typing("r"));
        frame(...key(Key.Z, CTRL));
        expect(textOf(name)).toBe("abQ");
    });

    test("paste, cut and composition events with no field focused are left unclaimed in Input.events", () => {
        const name = field("name", {text: "abc"});
        rootWith([name]);
        const events: InputEvent[] = [pasting("p"), CUT, {type: "composition", text: "k", caret: 1}];
        expect(frame(...events)).toEqual([]);
        expect([world.resources.get(UiFocus).focused, textOf(name), input.keyboardClaimed, input.events]).toEqual([NULL_ENTITY, "abc", false, events]);
    });

    test("a disabled field takes no paste and leaves Ctrl+V unclaimed", () => {
        const disabled = new UiInteractable();
        disabled.disabled = true;
        const off = field("off", {text: "zz", extra: [disabled]});
        rootWith([off]);
        focusOn(off);
        expect(frame(pasting("p"), ...key(Key.V, CTRL))).toEqual([]);
        expect([textOf(off), input.keyboardClaimed]).toEqual(["zz", false]);
    });
});

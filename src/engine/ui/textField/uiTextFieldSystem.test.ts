import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import {Key, keyForCharacter} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiScale} from "../node/uiScale";
import {UiShortcut} from "../input/uiShortcut";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "./uiTextField";
import {fieldEditing} from "./uiTextFieldEditing";
import {UiTextFieldState} from "./uiTextFieldState";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const FIELD_WIDTH = 10;
const DOUBLE_SCALE = 2;
const PAST_DOUBLE_CLICK_MS = 1000;
const NO_FOCUS = "none";
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const CTRL_SHIFT: Modifiers = {...NO_MODIFIERS, ctrl: true, shift: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const FIELD_EVENT_TYPES: ReadonlySet<string> = new Set(["change", "submit", "cancel", "focus", "blur", "shortcut"]);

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

function down(x: number, y: number, modifiers: Modifiers = NO_MODIFIERS, button: PointerButton = PointerButton.Left): InputEvent {
    return {type: "pointerDown", button, x, y, ...modifiers};
}

function up(x: number, y: number, button: PointerButton = PointerButton.Left): InputEvent {
    return {type: "pointerUp", button, x, y, ...NO_MODIFIERS};
}

function move(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, ...NO_MODIFIERS};
}

describe("UiTextFieldSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let root: Entity;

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

    function rootWith(children: readonly Entity[], scale: number = 1): Entity {
        const rootScale = new UiScale();
        rootScale.scale = scale;
        const layout = new UiLayout();
        layout.align = "start";
        const entity = entityManager.createEntity("root", [rootScale, layout]);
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

    function focusedName(): string {
        const focused = world.resources.get(UiFocus).focused;
        return focused === NULL_ENTITY ? NO_FOCUS : entityManager.nameOf(focused) ?? `#${focused}`;
    }

    function focusOn(entity: Entity): void {
        world.resources.get(UiFocus).focus(entity);
        world.step();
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

    test("typing into the focused field inserts the text, writes UiTextField.text, emits a change per edit and claims the keyboard", () => {
        input.useInputMap(inputMapOf({settings: {keys: [Key.O]}}));
        const settings = input.action("settings");
        const name = field("name");
        rootWith([name]);
        focusOn(name);
        expect(frame(...typing("Oo"))).toEqual(["change name", "change name"]);
        expect([textOf(name), input.keyboardClaimed, input.actionPressed(settings), input.keyPressed(Key.O)]).toEqual(["Oo", true, false, false]);
        expect(frame(...key(Key.Up), ...key(Key.F5))).toEqual([]);
        expect(input.keyboardClaimed).toBe(true);
    });

    test("text with no focused field goes nowhere and leaves the keys to the game", () => {
        const name = field("name");
        rootWith([name]);
        expect(frame(...typing("x"))).toEqual([]);
        expect([textOf(name), input.keyboardClaimed, input.keyPressed(Key.X)]).toEqual(["", false, true]);
    });

    test("arrows, Home and End move the caret, Shift extends, and Backspace and Delete edit around it", () => {
        const name = field("name", {text: "hello", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        expect(selectionOf(name)).toEqual([5, 5]);
        frame(...key(Key.Left), ...key(Key.Left), ...key(Key.Backspace));
        expect([textOf(name), selectionOf(name)]).toEqual(["helo", [2, 2]]);
        frame(...key(Key.Home), ...key(Key.Delete));
        expect(textOf(name)).toBe("elo");
        frame(...key(Key.End, SHIFT));
        expect(selectionOf(name)).toEqual([0, 3]);
        frame(...key(Key.Right));
        frame(...key(Key.Left, SHIFT), ...key(Key.Delete, SHIFT));
        expect([textOf(name), selectionOf(name)]).toEqual(["el", [2, 2]]);
        frame(...key(Key.Backspace, SHIFT));
        expect(textOf(name)).toBe("e");
    });

    test("Ctrl+arrows jump words, Ctrl+A selects all, Ctrl+Z undoes and Ctrl+Y or Ctrl+Shift+Z redo", () => {
        const name = field("name", {text: "one two", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        frame(...key(Key.Left, CTRL));
        expect(selectionOf(name)).toEqual([4, 4]);
        frame(...key(Key.Left, CTRL_SHIFT));
        expect(selectionOf(name)).toEqual([4, 0]);
        frame(...key(Key.Right, CTRL));
        expect(selectionOf(name)).toEqual([3, 3]);
        frame(...key(Key.A, CTRL), ...typing("x"));
        expect(textOf(name)).toBe("x");
        expect(frame(...key(Key.Z, CTRL))).toEqual(["change name"]);
        expect(textOf(name)).toBe("one two");
        frame(...key(Key.Y, CTRL));
        expect(textOf(name)).toBe("x");
        frame(...key(Key.Z, CTRL), ...key(Key.Z, CTRL_SHIFT));
        expect([textOf(name), input.keyboardClaimed]).toEqual(["x", true]);
    });

    test("other Ctrl chords are not consumed: they reach shortcuts and the game, and Ctrl+C without a selection stays free", () => {
        input.useInputMap(inputMapOf({quit: {chords: [{key: Key.C, ctrl: true}]}}));
        const quit = input.action("quit");
        const save = new UiShortcut();
        save.chord = "ctrl+s";
        save.name = "save";
        const name = field("name", {text: "abc"});
        root = rootWith([name]);
        entityManager.addComponent(root, save);
        world.step();
        focusOn(name);
        expect(frame(...key(Key.S, CTRL))).toEqual(["shortcut root"]);
        frame(...key(Key.End));
        expect(frame(...key(Key.C, CTRL))).toEqual([]);
        expect([input.keyboardClaimed, input.actionPressed(quit), textOf(name)]).toEqual([false, true, "abc"]);
    });

    test("Enter submits, and Escape reverts to the value at focus or the last submit, claiming only when there is an edit to cancel", () => {
        const name = field("name", {text: "ace", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        expect(frame(...key(Key.Enter))).toEqual(["submit name"]);
        frame(...typing("!"));
        expect(frame(...key(Key.Escape))).toEqual(["change name", "cancel name"]);
        expect([textOf(name), input.keyboardClaimed, focusedName()]).toEqual(["ace", true, "name"]);
        expect(frame(...key(Key.Escape))).toEqual([]);
        expect([input.keyboardClaimed, input.keyPressed(Key.Escape)]).toEqual([false, true]);
        frame(...typing("s"), ...key(Key.Enter));
        frame(...typing("?"));
        expect(frame(...key(Key.Escape))).toEqual(["change name", "cancel name"]);
        expect(textOf(name)).toBe("aces");
        const events = world.resources.get(UiEvents);
        frame(...typing("!"));
        expect(events.changed(name)).toBe(true);
        frame(...key(Key.Enter));
        expect([events.submitted(name), events.changed(name)]).toEqual([true, false]);
    });

    test("leaving a field submits it only when its text changed, and Tab stays traversal", () => {
        const first = field("first", {text: "a"});
        const second = field("second", {text: "b"});
        rootWith([first, second]);
        focusOn(first);
        expect(frame(...key(Key.Tab))).toEqual(["blur first", "focus second"]);
        frame(...typing("z"));
        expect(frame(...key(Key.Tab, SHIFT))).toEqual(["blur second", "focus first", "submit second"]);
        expect(textOf(second)).toBe("z");
        expect(frame(down(30, 10), up(30, 10))).toEqual(["blur first"]);
    });

    test("keyboard focus selects all with selectOnFocus, else puts the caret at the end; leaving drops the selection", () => {
        const selecting = field("selecting", {text: "abc"});
        const plain = field("plain", {text: "xyz", selectOnFocus: false});
        rootWith([selecting, plain]);
        frame(...key(Key.Tab));
        expect([focusedName(), selectionOf(selecting)]).toEqual(["selecting", [0, 3]]);
        frame(...key(Key.Tab));
        expect([focusedName(), selectionOf(plain), selectionOf(selecting)]).toEqual(["plain", [3, 3], [3, 3]]);
    });

    test("a press places the caret at the nearest column, Shift+press extends, a drag selects and a double click picks the word", () => {
        const name = field("name", {text: "one two"});
        rootWith([name]);
        frame(down(2.2, 0), up(2.2, 0));
        expect([focusedName(), selectionOf(name), world.resources.get(UiFocus).focusVisible]).toEqual(["name", [2, 2], false]);
        frame(down(5, 0, SHIFT), up(5, 0));
        expect(selectionOf(name)).toEqual([2, 5]);
        frame(down(1, 0));
        frame(move(6, 0));
        frame(up(6, 0));
        expect(selectionOf(name)).toEqual([1, 6]);
        world.step(PAST_DOUBLE_CLICK_MS);
        frame(down(5, 0), up(5, 0));
        frame(down(5, 0), up(5, 0));
        expect(selectionOf(name)).toEqual([4, 7]);
        frame(down(3, 0, NO_MODIFIERS, PointerButton.Right), up(3, 0, PointerButton.Right));
        expect(selectionOf(name)).toEqual([4, 7]);
    });

    test("pointer columns follow the root's scale and the field's scroll", () => {
        const name = field("name", {text: "abcdefghijklmnop", selectOnFocus: false});
        rootWith([name], DOUBLE_SCALE);
        focusOn(name);
        expect(component(entityManager, name, UiTextFieldState).scrollColumns).toBe(7);
        frame(down(4.9, 0), up(4.9, 0));
        expect(selectionOf(name)).toEqual([9, 9]);
    });

    test("game code writing the text resets the editor: caret at the end, no selection, no history", () => {
        const name = field("name", {text: "abc"});
        rootWith([name]);
        focusOn(name);
        frame(...typing("x"));
        component(entityManager, name, UiTextField).text = "reset";
        expect(frame(...key(Key.Z, CTRL))).toEqual([]);
        expect([textOf(name), selectionOf(name)]).toEqual(["reset", [5, 5]]);
        frame(...key(Key.Escape));
        expect(textOf(name)).toBe("reset");
    });

    test("maxLength caps typed text", () => {
        const name = field("name", {maxLength: 3});
        rootWith([name]);
        focusOn(name);
        frame(...typing("abcdef"));
        expect([textOf(name), input.keyboardClaimed]).toEqual(["abc", true]);
    });

    test("a field is a tab stop and click target on its own, and a UiFocusable on it overrides tab index and click focus", () => {
        const plain = field("plain");
        const skipped = new UiFocusable();
        skipped.tabIndex = -1;
        const noTab = field("noTab", {extra: [skipped]});
        const noClick = new UiFocusable();
        noClick.focusOnClick = false;
        const keyboardOnly = field("keyboardOnly", {extra: [noClick]});
        rootWith([plain, noTab, keyboardOnly]);
        frame(...key(Key.Tab));
        frame(...key(Key.Tab));
        expect(focusedName()).toBe("keyboardOnly");
        frame(down(1, 1), up(1, 1));
        expect(focusedName()).toBe("noTab");
        frame(down(1, 2), up(1, 2));
        expect(focusedName()).toBe("noTab");
    });

    test("a disabled field cannot be focused or edited and swallows the pointer", () => {
        const disabled = new UiInteractable();
        disabled.click = false;
        disabled.disabled = true;
        const off = field("off", {text: "x", extra: [disabled]});
        rootWith([off]);
        frame(...key(Key.Tab));
        expect(focusedName()).toBe(NO_FOCUS);
        frame(down(1, 0), up(1, 0));
        expect(focusedName()).toBe(NO_FOCUS);
        focusOn(off);
        expect(frame(...typing("y"))).toEqual([]);
        expect([focusedName(), textOf(off), input.keyboardClaimed]).toEqual([NO_FOCUS, "x", false]);
    });
});

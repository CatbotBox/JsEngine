import {beforeEach, describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key, keyForCharacter} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiClipboard} from "../input/uiClipboard";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiHost} from "../node/uiHost";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";
import {fieldEditing} from "../textField/uiTextFieldEditing";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {MultiLineTextEditing} from "./multiLineTextEditing";
import {UiTextArea} from "./uiTextArea";
import {UiTextAreaState} from "./uiTextAreaState";
import {UI_TEXT_AREA_SYSTEMS} from "./uiTextAreaSystems";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const AREA_WIDTH = 10;
const AREA_ROWS = 3;
const PAST_DOUBLE_CLICK_MS = 1000;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const CTRL_SHIFT: Modifiers = {...NO_MODIFIERS, ctrl: true, shift: true};
const FIELD_EVENT_TYPES: ReadonlySet<string> = new Set(["change", "submit", "cancel"]);

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", width, heightMode: "fixed", height});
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

function click(x: number, y: number, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "pointerDown", button: PointerButton.Left, x, y, ...modifiers}, {type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS}];
}

describe("UiTextArea", () => {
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

    function area(name: string, text: string, rows: number = AREA_ROWS): Entity {
        const field = Object.assign(new UiTextField(), {text, selectOnFocus: false});
        return entityManager.createEntity(name, [new UiTextArea(), field, fixedSize(AREA_WIDTH, rows)]);
    }

    function singleLine(name: string): Entity {
        return entityManager.createEntity(name, [new UiTextField(), fixedSize(AREA_WIDTH, 1)]);
    }

    function rootWith(children: readonly Entity[]): void {
        const layout = Object.assign(new UiLayout(), {align: "start"});
        attach(entityManager, entityManager.createEntity("root", [layout]), children);
        world.step();
    }

    function textOf(entity: Entity): string {
        return component(entityManager, entity, UiTextField).text;
    }

    function selectionOf(entity: Entity): [number, number] {
        const editing = fieldEditing(component(entityManager, entity, UiTextFieldState));
        return [editing.anchor, editing.caret];
    }

    function scrollRowsOf(entity: Entity): number {
        return component(entityManager, entity, UiTextAreaState).scrollRows;
    }

    function focusOn(entity: Entity): void {
        world.resources.get(UiFocus).focus(entity);
        world.step();
    }

    function blur(): string[] {
        world.resources.get(UiFocus).blur();
        return frame();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_TEXT_AREA_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a text area edits through multi-line editing; Enter inserts a line break, Ctrl+Enter and leaving commit with a submit", () => {
        const notes = area("notes", "");
        rootWith([notes]);
        focusOn(notes);
        expect(fieldEditing(component(entityManager, notes, UiTextFieldState))).toBeInstanceOf(MultiLineTextEditing);
        expect(frame(...typing("ab"), ...key(Key.Enter), ...typing("c"))).toEqual(["change notes", "change notes", "change notes", "change notes"]);
        expect(textOf(notes)).toBe("ab\nc");
        expect(frame(...key(Key.Enter, CTRL))).toEqual(["submit notes"]);
        expect(world.resources.get(UiFocus).focused).toBe(notes);
        frame(...key(Key.Enter, SHIFT), ...typing("d"));
        expect(textOf(notes)).toBe("ab\nc\nd");
        expect(blur()).toEqual(["submit notes"]);
    });

    test("Escape reverts to the committed text, line breaks included", () => {
        const notes = area("notes", "one");
        rootWith([notes]);
        focusOn(notes);
        frame(...key(Key.Enter), ...typing("two"));
        expect(frame(...key(Key.Escape))).toEqual(["change notes", "cancel notes"]);
        expect(textOf(notes)).toBe("one");
    });

    test("a single-line field beside a text area still submits on Enter and drops pasted line breaks", () => {
        const notes = area("notes", "");
        const name = singleLine("name");
        rootWith([notes, name]);
        focusOn(name);
        frame(...typing("x"));
        expect(frame(...key(Key.Enter))).toEqual(["submit name"]);
        frame({type: "paste", text: "a\nb"});
        expect(textOf(name)).toBe("xab");
    });

    test("Up and Down keep the goal column across a shorter line, Home and End stay on the line, Ctrl+Home and Ctrl+End reach the ends", () => {
        const notes = area("notes", "abcdef\nab\nabcd");
        rootWith([notes]);
        focusOn(notes);
        frame(...key(Key.Home, CTRL), ...key(Key.Right), ...key(Key.Right), ...key(Key.Right), ...key(Key.Right), ...key(Key.Right));
        expect(selectionOf(notes)).toEqual([5, 5]);
        frame(...key(Key.Down));
        expect(selectionOf(notes)).toEqual([9, 9]);
        frame(...key(Key.Down));
        expect(selectionOf(notes)).toEqual([14, 14]);
        frame(...key(Key.Up), ...key(Key.Up));
        expect(selectionOf(notes)).toEqual([5, 5]);
        frame(...key(Key.Up));
        expect(selectionOf(notes)).toEqual([0, 0]);
        frame(...key(Key.Down), ...key(Key.End));
        expect(selectionOf(notes)).toEqual([9, 9]);
        frame(...key(Key.Home, SHIFT));
        expect(selectionOf(notes)).toEqual([9, 7]);
        frame(...key(Key.Down, SHIFT));
        expect(selectionOf(notes)).toEqual([9, 10]);
        frame(...key(Key.End, CTRL_SHIFT));
        expect(selectionOf(notes)).toEqual([9, 14]);
        frame(...key(Key.Home, CTRL));
        expect(selectionOf(notes)).toEqual([0, 0]);
    });

    test("Page Down and Page Up move by the visible rows", () => {
        const notes = area("notes", "a\nb\nc\nd\ne\nf\ng", AREA_ROWS);
        rootWith([notes]);
        focusOn(notes);
        frame(...key(Key.Home, CTRL), ...key(Key.PageDown));
        expect(selectionOf(notes)).toEqual([6, 6]);
        frame(...key(Key.PageDown), ...key(Key.PageDown));
        expect(selectionOf(notes)).toEqual([12, 12]);
        frame(...key(Key.PageUp));
        expect(selectionOf(notes)).toEqual([6, 6]);
    });

    test("a press lands on the row under the pointer, Shift+press and a drag select across lines and a double click picks a word on its line", () => {
        const notes = area("notes", "one two\nthree four");
        rootWith([notes]);
        frame(...click(2.2, 1.5));
        expect(selectionOf(notes)).toEqual([10, 10]);
        frame(...click(1, 0.5, SHIFT));
        expect(selectionOf(notes)).toEqual([10, 1]);
        frame({type: "pointerDown", button: PointerButton.Left, x: 5, y: 0.5, ...NO_MODIFIERS});
        frame({type: "pointerMove", x: 3, y: 1.5, ...NO_MODIFIERS});
        frame({type: "pointerUp", button: PointerButton.Left, x: 3, y: 1.5, ...NO_MODIFIERS});
        expect(selectionOf(notes)).toEqual([5, 11]);
        world.step(PAST_DOUBLE_CLICK_MS);
        frame(...click(7, 1.5));
        frame(...click(7, 1.5));
        expect(selectionOf(notes)).toEqual([14, 18]);
        world.step(PAST_DOUBLE_CLICK_MS);
        frame(...click(9, 0.5));
        frame(...click(9, 0.5));
        expect(selectionOf(notes)).toEqual([4, 7]);
    });

    test("the row scroll follows the caret down and back up, and presses map through the scroll", () => {
        const notes = area("notes", "a\nb\nc\nd\ne\nf", AREA_ROWS);
        rootWith([notes]);
        focusOn(notes);
        expect(scrollRowsOf(notes)).toBe(3);
        frame(...click(0, 0.5));
        expect(selectionOf(notes)).toEqual([6, 6]);
        frame(...key(Key.Up), ...key(Key.Up));
        expect(scrollRowsOf(notes)).toBe(1);
        frame(...key(Key.Home, CTRL));
        expect(scrollRowsOf(notes)).toBe(0);
    });

    test("a long line scrolls sideways to show the caret, and the scroll comes back for a short line", () => {
        const notes = area("notes", "abcdefghijklmnop\nab");
        rootWith([notes]);
        focusOn(notes);
        frame(...key(Key.Home, CTRL), ...key(Key.End));
        expect(component(entityManager, notes, UiTextAreaState).scrollUnits).toBe(7);
        frame(...key(Key.Down));
        expect(component(entityManager, notes, UiTextAreaState).scrollUnits).toBe(2);
    });

    test("copy and cut carry the selected line breaks and paste inserts them", () => {
        const host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
        const notes = area("notes", "ab\ncd");
        rootWith([notes]);
        focusOn(notes);
        frame(...key(Key.A, CTRL), ...key(Key.C, CTRL));
        expect(host.writtenTexts).toEqual(["ab\ncd"]);
        frame(...key(Key.Home, CTRL), ...key(Key.Right), ...key(Key.Down, SHIFT), ...key(Key.X, CTRL));
        expect([textOf(notes), world.resources.get(UiClipboard).text]).toEqual(["ad", "b\nc"]);
        frame(...key(Key.V, CTRL), ...key(Key.V, CTRL));
        expect(textOf(notes)).toBe("ab\ncb\ncd");
        frame({type: "paste", text: "x\r\ny"});
        expect(textOf(notes)).toBe("ab\ncb\ncx\nyd");
    });

    test("under proportional metrics the goal column is kept in units and presses map through the glyph advances", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        const notes = area("notes", "WWW\niiiiii");
        rootWith([notes]);
        focusOn(notes);
        frame(...key(Key.Home, CTRL), ...key(Key.Right), ...key(Key.Right), ...key(Key.Down));
        expect(selectionOf(notes)).toEqual([4 + 2 * WIDE_ADVANCE / NARROW_ADVANCE, 4 + 2 * WIDE_ADVANCE / NARROW_ADVANCE]);
        frame(...click(WIDE_ADVANCE + 0.1, 0.5));
        expect(selectionOf(notes)).toEqual([1, 1]);
    });

    test("the host's text input caret follows the caret's line", () => {
        const host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
        const notes = area("notes", "ab\ncd");
        rootWith([notes]);
        focusOn(notes);
        const caret = host.textInputStates[host.textInputStates.length - 1]!.caretRect;
        expect([caret.x, caret.y]).toEqual([2, 1]);
        frame(...key(Key.Up));
        const moved = host.textInputStates[host.textInputStates.length - 1]!.caretRect;
        expect([moved.x, moved.y]).toEqual([2, 0]);
    });
});

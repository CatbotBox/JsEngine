import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {attachChildren, createUiTestWorld, focusOn, namedEvents, stepWith, tapKey, typeText} from "../../testing/uiTestRig";
import {NULL_ENTITY} from "../../core";
import type {Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import {Key} from "../../input/key";
import {UiClipboard} from "../input/uiClipboard";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiFocus} from "../input/uiFocus";
import {UiHost} from "../node/uiHost";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {blurField, createField, selectionOf, textOf} from "./textFieldTestRig";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const CTRL_SHIFT: Modifiers = {...NO_MODIFIERS, ctrl: true, shift: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const NATIVE_CLIPBOARD_EVENTS = true;
const FIELD_EVENT_TYPES: ReadonlySet<string> = new Set(["change", "submit", "cancel"]);

function pasting(text: string): InputEvent {
    return {type: "paste", text};
}

const CUT: InputEvent = {type: "clipboard", command: "cut"};

describe("text field clipboard", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return namedEvents(world, FIELD_EVENT_TYPES);
    }

    function rootWith(children: readonly Entity[]): Entity {
        const layout = new UiLayout();
        layout.align = "start";
        const entity = entityManager.createEntity("root", [layout]);
        attachChildren(entityManager, entity, children);
        world.step();
        return entity;
    }

    function hostedBy(host: MemoryUiHost): MemoryUiHost {
        world.resources.insert(new UiHost(host));
        return host;
    }

    function clipboardText(): string {
        return world.resources.getOrCreate(UiClipboard).text;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        input = world.resources.getOrCreate(Input);
    });

    test("with no host, Ctrl+C copies the selection into the world's clipboard and Ctrl+V pastes it into another field", () => {
        input.useInputMap(inputMapOf({quit: {chords: [{key: Key.C, ctrl: true}]}}));
        const quit = input.action("quit");
        const from = createField(world, "from", {text: "hello"});
        const to = createField(world, "to", {text: "ab", selectOnFocus: false});
        rootWith([from, to]);
        focusOn(world, from);
        expect(frame(...tapKey(Key.C, CTRL))).toEqual([]);
        expect([clipboardText(), input.keyboardClaimed, input.actionPressed(quit), textOf(world, from)]).toEqual(["hello", true, false, "hello"]);
        focusOn(world, to);
        expect(frame(...tapKey(Key.V, CTRL))).toEqual(["change to"]);
        expect([textOf(world, to), selectionOf(world, to), input.keyboardClaimed]).toEqual(["abhello", [7, 7], true]);
    });

    test("Ctrl+X cuts the selection as one undo step with a change event, and Ctrl+C or Ctrl+X without a selection are not claimed", () => {
        const name = createField(world, "name", {text: "one two", selectOnFocus: false});
        rootWith([name]);
        focusOn(world, name);
        frame(...tapKey(Key.Left, CTRL_SHIFT));
        expect(frame(...tapKey(Key.X, CTRL))).toEqual(["change name"]);
        expect([textOf(world, name), clipboardText(), input.keyboardClaimed]).toEqual(["one ", "two", true]);
        frame(...tapKey(Key.C, CTRL));
        expect(input.keyboardClaimed).toBe(false);
        frame(...tapKey(Key.X, CTRL));
        expect([input.keyboardClaimed, textOf(world, name)]).toEqual([false, "one "]);
        frame(...tapKey(Key.Z, CTRL));
        expect(textOf(world, name)).toBe("one two");
    });

    test("Ctrl+V is claimed whenever an editable field is focused, even with an empty clipboard; Ctrl+Shift+V is not handled", () => {
        const name = createField(world, "name", {text: "x"});
        rootWith([name]);
        focusOn(world, name);
        expect(frame(...tapKey(Key.V, CTRL))).toEqual([]);
        expect([textOf(world, name), input.keyboardClaimed]).toEqual(["x", true]);
        frame(...tapKey(Key.V, CTRL_SHIFT));
        expect(input.keyboardClaimed).toBe(false);
    });

    test("a host without native clipboard events gets every copy and cut through writeText and never a copy text", () => {
        const host = hostedBy(new MemoryUiHost());
        const name = createField(world, "name", {text: "abc"});
        rootWith([name]);
        focusOn(world, name);
        frame(...tapKey(Key.C, CTRL));
        frame(...tapKey(Key.Right), ...tapKey(Key.Left, SHIFT), ...tapKey(Key.X, CTRL));
        expect([host.writtenTexts, host.copyTexts, textOf(world, name), clipboardText()]).toEqual([["abc", "c"], [], "ab", "c"]);
        frame(...tapKey(Key.V, CTRL));
        expect(textOf(world, name)).toBe("abc");
    });

    test("with native clipboard events Ctrl+C, Ctrl+X and Ctrl+V are only claimed; the host's paste and cut events edit the field", () => {
        const host = hostedBy(new MemoryUiHost({nativeClipboardEvents: NATIVE_CLIPBOARD_EVENTS}));
        const name = createField(world, "name", {text: "abc"});
        rootWith([name]);
        focusOn(world, name);
        expect(frame(...tapKey(Key.C, CTRL), ...tapKey(Key.X, CTRL), ...tapKey(Key.V, CTRL))).toEqual([]);
        expect([textOf(world, name), clipboardText(), host.writtenTexts, input.keyboardClaimed]).toEqual(["abc", "", [], true]);
        expect(frame(CUT)).toEqual(["change name"]);
        expect([textOf(world, name), input.keyboardClaimed]).toEqual(["", true]);
        expect(frame(pasting("xyz"))).toEqual(["change name"]);
        expect([textOf(world, name), selectionOf(world, name), input.keyboardClaimed]).toEqual(["xyz", [3, 3], true]);
        frame(...tapKey(Key.C, CTRL));
        expect(input.keyboardClaimed).toBe(false);
    });

    test("with native clipboard events the focused field's selection is pushed as copy text whenever it changes, and emptied on blur", () => {
        const host = hostedBy(new MemoryUiHost({nativeClipboardEvents: NATIVE_CLIPBOARD_EVENTS}));
        const name = createField(world, "name", {text: "hello"});
        rootWith([name]);
        focusOn(world, name);
        expect(host.copyTexts).toEqual(["hello"]);
        frame(...tapKey(Key.Left, SHIFT));
        frame();
        expect(host.copyTexts).toEqual(["hello", "hell"]);
        frame(...tapKey(Key.End));
        expect(host.copyTexts).toEqual(["hello", "hell", ""]);
        frame(...tapKey(Key.A, CTRL));
        blurField(world);
        expect(host.copyTexts).toEqual(["hello", "hell", "", "hello", ""]);
    });

    test("a paste goes through the insert rules as its own undo step, never merged with the typing around it", () => {
        const name = createField(world, "name", {maxLength: 6});
        rootWith([name]);
        focusOn(world, name);
        frame(...typeText("ab"), pasting("X\n\ty"), ...typeText("cdef"));
        expect(textOf(world, name)).toBe("abXycd");
        frame(...tapKey(Key.Z, CTRL));
        expect(textOf(world, name)).toBe("abXy");
        frame(...tapKey(Key.Z, CTRL));
        expect(textOf(world, name)).toBe("ab");
        frame(pasting("Q"), ...typeText("r"));
        frame(...tapKey(Key.Z, CTRL));
        expect(textOf(world, name)).toBe("abQ");
    });

    test("paste, cut and composition events with no field focused are left unclaimed in Input.events", () => {
        const name = createField(world, "name", {text: "abc"});
        rootWith([name]);
        const events: InputEvent[] = [pasting("p"), CUT, {type: "composition", text: "k", caret: 1}];
        expect(frame(...events)).toEqual([]);
        expect([world.resources.get(UiFocus).focused, textOf(world, name), input.keyboardClaimed, input.events]).toEqual([NULL_ENTITY, "abc", false, events]);
    });

    test("a disabled field takes no paste and leaves Ctrl+V unclaimed", () => {
        const disabled = new UiInteractable();
        disabled.disabled = true;
        const off = createField(world, "off", {text: "zz", extra: [disabled]});
        rootWith([off]);
        focusOn(world, off);
        expect(frame(pasting("p"), ...tapKey(Key.V, CTRL))).toEqual([]);
        expect([textOf(world, off), input.keyboardClaimed]).toEqual(["zz", false]);
    });
});

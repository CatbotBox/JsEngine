import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {FAKE_CARET_UNITS, FAKE_TEXT_METRICS, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {attachChildren, componentOf, createUiTestWorld, fixedWidth, focusOn, namedEvents, stepWith, tapKey, typeText} from "../../testing/uiTestRig";
import type {Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiHost} from "../node/uiHost";
import type {UiTextInputState} from "../node/uiHost";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiScale} from "../node/uiScale";
import {fieldEditing} from "./uiTextFieldEditing";
import {UiTextFieldState} from "./uiTextFieldState";
import {blurField, createField, textOf} from "./textFieldTestRig";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const FIELD_WIDTH = 10;
const NARROW_WIDTH = 4;
const DOUBLE_SCALE = 2;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const FIELD_EVENT_TYPES: ReadonlySet<string> = new Set(["change", "submit", "cancel"]);

function composing(text: string, caret: number = [...text].length): InputEvent {
    return {type: "composition", text, caret};
}

const COMPOSITION_END: InputEvent = {type: "composition", text: "", caret: 0};

function caretAt(x: number, y: number, unit: number = 1): UiTextInputState {
    return {caretRect: {x: x * unit, y: y * unit, width: unit, height: unit}};
}

describe("text field composition", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let host: MemoryUiHost;

    function frame(...events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return namedEvents(world, FIELD_EVENT_TYPES);
    }

    function rootWith(children: readonly Entity[], scale: number = 1): Entity {
        const rootScale = new UiScale();
        rootScale.scale = scale;
        const layout = new UiLayout();
        layout.align = "start";
        layout.paddingLeft = 1;
        layout.paddingTop = 2;
        const entity = entityManager.createEntity("root", [rootScale, layout]);
        attachChildren(entityManager, entity, children);
        world.step();
        return entity;
    }

    function stateOf(entity: Entity): UiTextFieldState {
        return componentOf(entityManager, entity, UiTextFieldState);
    }

    function preeditOf(entity: Entity): [string, number] {
        const state = stateOf(entity);
        return [state.preedit, state.preeditCaret];
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        input = world.resources.getOrCreate(Input);
        host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
    });

    test("a composition is a preedit beside the model: no change event, no undo step, and the committed text arrives as text", () => {
        const name = createField(world, "name", {text: "ab", selectOnFocus: false});
        rootWith([name]);
        focusOn(world, name);
        expect(frame(composing("か"), composing("かな", 1))).toEqual([]);
        expect([textOf(world, name), preeditOf(name), fieldEditing(stateOf(name)).undoSteps, input.keyboardClaimed]).toEqual(["ab", ["かな", 1], 0, true]);
        expect(frame(COMPOSITION_END, {type: "text", text: "仮名"})).toEqual(["change name"]);
        expect([textOf(world, name), preeditOf(name)]).toEqual(["ab仮名", ["", 0]]);
        frame(...tapKey(Key.Z, CTRL));
        expect(textOf(world, name)).toBe("ab");
    });

    test("a composition caret past the preedit is clamped to its end", () => {
        const name = createField(world, "name");
        rootWith([name]);
        focusOn(world, name);
        frame(composing("ab", 7));
        expect(preeditOf(name)).toEqual(["ab", 2]);
    });

    test("Escape ends the composition alone and is claimed, so an edit is only cancelled by the next Escape", () => {
        const name = createField(world, "name", {text: "ab", selectOnFocus: false});
        rootWith([name]);
        focusOn(world, name);
        frame(...typeText("c"), composing("k"));
        expect(frame(...tapKey(Key.Escape))).toEqual([]);
        expect([textOf(world, name), preeditOf(name), input.keyboardClaimed]).toEqual(["abc", ["", 0], true]);
        expect(frame(...tapKey(Key.Escape))).toEqual(["change name", "cancel name"]);
        expect(textOf(world, name)).toBe("ab");
    });

    test("leaving the field ends the composition", () => {
        const name = createField(world, "name");
        rootWith([name]);
        focusOn(world, name);
        frame(composing("k"));
        blurField(world);
        expect([preeditOf(name), textOf(world, name)]).toEqual([["", 0], ""]);
    });

    test("the IME is placed at the drawn caret in screen units when a field is focused and moves only when the caret does", () => {
        const name = createField(world, "name", {text: "abc", selectOnFocus: false});
        rootWith([name]);
        focusOn(world, name);
        expect(host.textInputStates).toEqual([caretAt(4, 2)]);
        frame(...typeText("d"));
        frame();
        frame(...tapKey(Key.Home));
        expect(host.textInputStates).toEqual([caretAt(4, 2), caretAt(5, 2), caretAt(1, 2)]);
        frame(composing("xyz", 2));
        expect(host.textInputStates.at(-1)).toEqual(caretAt(3, 2));
        blurField(world);
        frame();
        expect(host.textInputStates.slice(-2)).toEqual([caretAt(3, 2), null]);
    });

    test("the IME caret follows the field's horizontal scroll and the root's scale", () => {
        const name = createField(world, "name", {text: "abcdefgh", width: NARROW_WIDTH});
        rootWith([name], DOUBLE_SCALE);
        focusOn(world, name);
        expect(host.textInputStates).toEqual([caretAt(4, 2, DOUBLE_SCALE)]);
    });

    test("under proportional text metrics the IME caret sits after the advances before it and is as wide as the metrics' caret", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        const name = createField(world, "name", {text: "iW", selectOnFocus: false});
        rootWith([name]);
        focusOn(world, name);
        const fieldLeft = 1, fieldTop = 2;
        const caretRect = (x: number): UiTextInputState => ({caretRect: {...caretAt(x, fieldTop).caretRect, width: FAKE_CARET_UNITS}});
        expect(host.textInputStates.at(-1)).toEqual(caretRect(fieldLeft + NARROW_ADVANCE + WIDE_ADVANCE));
        frame(composing("Wi", 1));
        expect(host.textInputStates.at(-1)).toEqual(caretRect(fieldLeft + NARROW_ADVANCE + WIDE_ADVANCE + WIDE_ADVANCE));
    });

    test("focus on a field that is not editable leaves the IME inactive", () => {
        const name = createField(world, "name");
        const other = entityManager.createEntity("label", [fixedWidth(FIELD_WIDTH)]);
        rootWith([name, other]);
        focusOn(world, other);
        expect(host.textInputStates).toEqual([]);
        focusOn(world, name);
        focusOn(world, other);
        expect(host.textInputStates).toEqual([caretAt(1, 2), null]);
    });
});

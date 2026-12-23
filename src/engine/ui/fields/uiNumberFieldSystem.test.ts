import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, fixedWidth, focusOn, stepWith, tapKey, typeText} from "../../testing/uiTestRig";
import {NULL_ENTITY} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiNumberField} from "./uiNumberField";
import {NUMBER_FIELD_SHIFT_STEPS} from "./uiNumberFieldKeys";
import {UI_NUMBER_FIELD_SYSTEMS} from "./uiNumberFieldSystem";
import {SCRUB_THRESHOLD_UNITS, SCRUB_UNITS_PER_STEP} from "./uiStepGesture";
import {UiTextField} from "../textField/uiTextField";
import {fieldEditing} from "../textField/uiTextFieldEditing";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {HALF} from "../../math/units";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const FIELD_WIDTH = 10;
const ROW_Y = 0;
const PRESS_X = 2;
const STEP = 0.25;
const SCRUB_STEPS = 2;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const QUARTERS: Partial<UiNumberField> = {value: 1, min: 0, max: 10, step: STEP, decimals: 2};

function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", x: number): InputEvent {
    if (type === "pointerMove") return {type, x, y: ROW_Y, ...NO_MODIFIERS};
    return {type, button: PointerButton.Left, x, y: ROW_Y, ...NO_MODIFIERS};
}

describe("UiNumberFieldSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return world.resources.get(UiEvents).of("change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function numberField(fields: Partial<UiNumberField> = QUARTERS, ...extra: Component[]): Entity {
        const entity = entityManager.createEntity("jitter", [Object.assign(new UiNumberField(), fields), fixedWidth(FIELD_WIDTH), ...extra]);
        const layout = new UiLayout();
        layout.align = "start";
        const root = entityManager.createEntity("root", [layout]);
        entityManager.addComponent(root, new Children(entity));
        entityManager.addComponent(entity, new Parent(root));
        world.step();
        return entity;
    }

    function shown(entity: Entity): [number, string] {
        return [componentOf(entityManager, entity, UiNumberField).value, componentOf(entityManager, entity, UiTextField).text];
    }

    function retyped(text: string): string[] {
        frame(...tapKey(Key.A, CTRL), ...typeText(text));
        return frame(...tapKey(Key.Enter));
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        input = world.resources.getOrCreate(Input);
    });

    test("a new field shows its value to its decimals, and a value set from code shows without a change", () => {
        const jitter = numberField();
        expect(shown(jitter)).toEqual([1, "1.00"]);
        componentOf(entityManager, jitter, UiNumberField).value = 0.75;
        expect([frame(), shown(jitter)]).toEqual([[], [0.75, "0.75"]]);
    });

    test("Enter commits a number clamped and rounded into the value with one change; the same value or text that is no number only reshows the value", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        expect([retyped("7.257"), shown(jitter)]).toEqual([["change jitter"], [7.26, "7.26"]]);
        expect([retyped("7.260"), shown(jitter)]).toEqual([[], [7.26, "7.26"]]);
        expect([retyped("abc"), shown(jitter)]).toEqual([[], [7.26, "7.26"]]);
        expect([retyped("99"), shown(jitter)]).toEqual([["change jitter"], [10, "10.00"]]);
    });

    test("an exact field stores and shows what is typed, and arrows and drags keep those decimals", () => {
        const jitter = numberField({...QUARTERS, exact: true});
        focusOn(world, jitter);
        expect([retyped("0.125"), shown(jitter)]).toEqual([["change jitter"], [0.125, "0.125"]]);
        expect([frame(...tapKey(Key.Up)), shown(jitter)]).toEqual([["change jitter"], [0.375, "0.375"]]);
        expect([retyped("0.001"), shown(jitter)]).toEqual([["change jitter"], [0.001, "0.001"]]);
        world.resources.get(UiFocus).blur();
        frame();
        frame(pointer("pointerDown", PRESS_X));
        frame(pointer("pointerMove", PRESS_X + SCRUB_STEPS * SCRUB_UNITS_PER_STEP));
        expect(shown(jitter)).toEqual([0.501, "0.501"]);
    });

    test("losing focus with typed text commits it like Enter, and Esc drops the typed text", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        frame(...typeText("3"));
        world.resources.get(UiFocus).blur();
        expect([frame(), shown(jitter)]).toEqual([["change jitter"], [3, "3.00"]]);
        focusOn(world, jitter);
        frame(...typeText("5"));
        frame(...tapKey(Key.Escape));
        expect(shown(jitter)).toEqual([3, "3.00"]);
    });

    test("ArrowUp and ArrowDown step the focused field, Shift steps ten times, and an end it would pass clamps without a change", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        expect([frame(...tapKey(Key.Up)), shown(jitter)]).toEqual([["change jitter"], [1 + STEP, "1.25"]]);
        expect([frame(...tapKey(Key.Down)), shown(jitter)]).toEqual([["change jitter"], [1, "1.00"]]);
        expect([frame(...tapKey(Key.Up, SHIFT)), shown(jitter)]).toEqual([["change jitter"], [1 + NUMBER_FIELD_SHIFT_STEPS * STEP, "3.50"]]);
        expect([frame(...tapKey(Key.Down, SHIFT)), frame(...tapKey(Key.Down, SHIFT)), shown(jitter)]).toEqual([["change jitter"], ["change jitter"], [0, "0.00"]]);
        expect([frame(...tapKey(Key.Down)), input.keyboardClaimed, shown(jitter)]).toEqual([[], true, [0, "0.00"]]);
    });

    test("an arrow key steps from the typed text and replaces it", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        frame(...typeText("4"));
        expect([frame(...tapKey(Key.Up)), shown(jitter)]).toEqual([["change jitter"], [4 + STEP, "4.25"]]);
    });

    test("typing reports no change until the typed number is committed, which reports exactly one", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        const whileTyping = [...frame(...tapKey(Key.A, CTRL)), ...frame(...typeText("4")), ...frame(...typeText(".5")), ...frame(...tapKey(Key.Backspace))];
        expect([whileTyping, frame(...tapKey(Key.Enter)), shown(jitter)]).toEqual([[], ["change jitter"], [4, "4.00"]]);
    });

    test("Left and Right still move the caret and change nothing", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        const changes = [...frame(...tapKey(Key.Left)), ...frame(...tapKey(Key.Right))];
        const editing = fieldEditing(componentOf(entityManager, jitter, UiTextFieldState));
        expect([changes, editing.anchor, editing.caret, shown(jitter)]).toEqual([[], 1, 1, [1, "1.00"]]);
    });

    test("dragging an unfocused field sideways past the threshold scrubs one step per unit and leaves it unfocused", () => {
        const jitter = numberField();
        expect(frame(pointer("pointerDown", PRESS_X))).toEqual([]);
        expect(frame(pointer("pointerMove", PRESS_X + SCRUB_THRESHOLD_UNITS * HALF))).toEqual([]);
        expect([frame(pointer("pointerMove", PRESS_X + SCRUB_STEPS * SCRUB_UNITS_PER_STEP)), shown(jitter)]).toEqual([["change jitter"], [1 + SCRUB_STEPS * STEP, "1.50"]]);
        expect(world.resources.get(UiFocus).focused).toBe(NULL_ENTITY);
        expect([frame(pointer("pointerMove", PRESS_X - SCRUB_UNITS_PER_STEP)), shown(jitter)]).toEqual([["change jitter"], [1 - STEP, "0.75"]]);
        frame(pointer("pointerUp", PRESS_X - SCRUB_UNITS_PER_STEP));
        expect([world.resources.get(UiFocus).focused, frame(pointer("pointerMove", PRESS_X)), shown(jitter)]).toEqual([NULL_ENTITY, [], [1 - STEP, "0.75"]]);
    });

    test("a press and release that stays inside the threshold focuses the field for editing and changes nothing", () => {
        const jitter = numberField();
        frame(pointer("pointerDown", PRESS_X));
        frame(pointer("pointerMove", PRESS_X + SCRUB_THRESHOLD_UNITS * HALF));
        expect([frame(pointer("pointerUp", PRESS_X + SCRUB_THRESHOLD_UNITS * HALF)), world.resources.get(UiFocus).focused, shown(jitter)]).toEqual([[], jitter, [1, "1.00"]]);
    });

    test("dragging a field that already had focus selects text instead of scrubbing", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        frame(pointer("pointerDown", 1));
        expect(frame(pointer("pointerMove", PRESS_X + SCRUB_STEPS))).toEqual([]);
        const editing = fieldEditing(componentOf(entityManager, jitter, UiTextFieldState));
        expect([editing.anchor, editing.caret, world.resources.get(UiFocus).focused, shown(jitter)]).toEqual([1, 4, jitter, [1, "1.00"]]);
    });

    test("a disabled field neither scrubs nor steps", () => {
        const jitter = numberField(QUARTERS, Object.assign(new UiInteractable(), {disabled: true}));
        frame(pointer("pointerDown", PRESS_X));
        expect(frame(pointer("pointerMove", PRESS_X + SCRUB_STEPS))).toEqual([]);
        frame(pointer("pointerUp", PRESS_X + SCRUB_STEPS));
        focusOn(world, jitter);
        expect([frame(...tapKey(Key.Up)), shown(jitter)]).toEqual([[], [1, "1.00"]]);
    });
});

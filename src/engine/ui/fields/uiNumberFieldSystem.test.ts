import {beforeEach, describe, expect, test} from "../../testing/harness";
import {ALT, changesAfter, componentOf, createUiTestWorld, CTRL, fixedWidth, focusOn, pointerAt, SHIFT, spawnRoot, tapKey, typeText} from "../../testing/uiTestRig";
import {NULL_ENTITY} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiNumberField} from "./uiNumberField";
import {NUMBER_FIELD_SHIFT_STEPS} from "./uiNumberFieldKeys";
import {UI_NUMBER_FIELD_SYSTEMS} from "./uiNumberFieldSystem";
import {FASTER_SCRUB, SCRUB_THRESHOLD_UNITS, SCRUB_UNITS_PER_STEP} from "./uiStepGesture";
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
const QUARTERS: Partial<UiNumberField> = {value: 1, min: 0, max: 10, step: STEP, decimals: 2};

describe("UiNumberFieldSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): string[] {
        return changesAfter(world, events);
    }

    function numberField(fields: Partial<UiNumberField> = QUARTERS, ...extra: Component[]): Entity {
        const entity = entityManager.createEntity("jitter", [Object.assign(new UiNumberField(), fields), fixedWidth(FIELD_WIDTH), ...extra]);
        spawnRoot(entityManager, [entity]);
        world.step();
        return entity;
    }

    function shown(entity: Entity): [number, string] {
        return [componentOf(entityManager, entity, UiNumberField).value, componentOf(entityManager, entity, UiTextField).text];
    }

    function retyped(text: string): string[] {
        return [...frame(...tapKey(Key.A, CTRL), ...typeText(text)), ...frame(...tapKey(Key.Enter))];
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

    test("an exact field draws a long number short until it is focused, and focusing and leaving it changes nothing", () => {
        const long = 12.345678901234567;
        const jitter = numberField({value: long, min: 0, max: 100, step: STEP, decimals: 2, exact: true});
        const unfocusedText = (): string => componentOf(entityManager, jitter, UiTextFieldState).unfocusedText;
        expect([shown(jitter), unfocusedText()]).toEqual([[long, String(long)], "12.34568"]);
        focusOn(world, jitter);
        const changes = [...frame(), ...frame(...tapKey(Key.Enter))];
        world.resources.get(UiFocus).blur();
        expect([[...changes, ...frame()], shown(jitter), unfocusedText()]).toEqual([[], [long, String(long)], "12.34568"]);
        componentOf(entityManager, jitter, UiNumberField).value = 0.1 + 0.2;
        expect([frame(), unfocusedText()]).toEqual([[], "0.30"]);
        componentOf(entityManager, jitter, UiNumberField).mixed = true;
        expect([frame(), unfocusedText()]).toEqual([[], ""]);
    });

    test("an exact field stores and shows what is typed, and arrows and drags keep those decimals", () => {
        const jitter = numberField({...QUARTERS, exact: true});
        focusOn(world, jitter);
        expect([retyped("0.125"), shown(jitter)]).toEqual([["change jitter"], [0.125, "0.125"]]);
        expect([frame(...tapKey(Key.Up)), shown(jitter)]).toEqual([["change jitter"], [0.375, "0.375"]]);
        expect([retyped("0.001"), shown(jitter)]).toEqual([["change jitter"], [0.001, "0.001"]]);
        world.resources.get(UiFocus).blur();
        frame();
        frame(pointerAt("pointerDown", PRESS_X, ROW_Y));
        frame(pointerAt("pointerMove", PRESS_X + SCRUB_STEPS * SCRUB_UNITS_PER_STEP, ROW_Y));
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

    test("dragging an unfocused field sideways past the threshold scrubs one step per unit and leaves it unfocused", () => {
        const jitter = numberField();
        expect(frame(pointerAt("pointerDown", PRESS_X, ROW_Y))).toEqual([]);
        expect(frame(pointerAt("pointerMove", PRESS_X + SCRUB_THRESHOLD_UNITS * HALF, ROW_Y))).toEqual([]);
        expect([frame(pointerAt("pointerMove", PRESS_X + SCRUB_STEPS * SCRUB_UNITS_PER_STEP, ROW_Y)), shown(jitter)]).toEqual([["change jitter"], [1 + SCRUB_STEPS * STEP, "1.50"]]);
        expect(world.resources.get(UiFocus).focused).toBe(NULL_ENTITY);
        expect([frame(pointerAt("pointerMove", PRESS_X - SCRUB_UNITS_PER_STEP, ROW_Y)), shown(jitter)]).toEqual([["change jitter"], [1 - STEP, "0.75"]]);
        frame(pointerAt("pointerUp", PRESS_X - SCRUB_UNITS_PER_STEP, ROW_Y));
        expect([world.resources.get(UiFocus).focused, frame(pointerAt("pointerMove", PRESS_X, ROW_Y)), shown(jitter)]).toEqual([NULL_ENTITY, [], [1 - STEP, "0.75"]]);
    });

    test("a drag goes ten steps per unit with Shift and a tenth of a step with Alt, from where the value was when the key changed", () => {
        const exact = numberField({...QUARTERS, max: 100, step: 0.1, exact: true});
        const movedTo = (units: number, modifiers?: Modifiers): number => {
            frame({...pointerAt("pointerMove", PRESS_X + units * SCRUB_UNITS_PER_STEP, ROW_Y), ...modifiers});
            return shown(exact)[0];
        };
        frame(pointerAt("pointerDown", PRESS_X, ROW_Y));
        expect([movedTo(1), movedTo(3, SHIFT), movedTo(4)]).toEqual([1.1, 1.1 + 2 * FASTER_SCRUB * 0.1, 3.2]);
        expect([movedTo(5, ALT), movedTo(7, ALT), movedTo(8)]).toEqual([3.21, 3.23, 3.33]);
        expect(movedTo(9, {...SHIFT, alt: true})).toBe(3.43);
    });

    test("Alt moves a whole number by one step per ten units", () => {
        const lives = numberField({value: 3, min: 0, max: 9, step: 1, decimals: 0});
        frame(pointerAt("pointerDown", PRESS_X, ROW_Y));
        frame({...pointerAt("pointerMove", PRESS_X + 10 * SCRUB_UNITS_PER_STEP, ROW_Y), ...ALT});
        expect(shown(lives)).toEqual([4, "4"]);
    });

    test("a press and release that stays inside the threshold focuses the field for editing and changes nothing", () => {
        const jitter = numberField();
        frame(pointerAt("pointerDown", PRESS_X, ROW_Y));
        frame(pointerAt("pointerMove", PRESS_X + SCRUB_THRESHOLD_UNITS * HALF, ROW_Y));
        expect([frame(pointerAt("pointerUp", PRESS_X + SCRUB_THRESHOLD_UNITS * HALF, ROW_Y)), world.resources.get(UiFocus).focused, shown(jitter)]).toEqual([[], jitter, [1, "1.00"]]);
    });

    test("dragging a field that already had focus selects text instead of scrubbing", () => {
        const jitter = numberField();
        focusOn(world, jitter);
        frame(pointerAt("pointerDown", 1, ROW_Y));
        expect(frame(pointerAt("pointerMove", PRESS_X + SCRUB_STEPS, ROW_Y))).toEqual([]);
        const editing = fieldEditing(componentOf(entityManager, jitter, UiTextFieldState));
        expect([editing.anchor, editing.caret, world.resources.get(UiFocus).focused, shown(jitter)]).toEqual([1, 4, jitter, [1, "1.00"]]);
    });

    test("a disabled field neither scrubs nor steps", () => {
        const jitter = numberField(QUARTERS, Object.assign(new UiInteractable(), {disabled: true}));
        frame(pointerAt("pointerDown", PRESS_X, ROW_Y));
        expect(frame(pointerAt("pointerMove", PRESS_X + SCRUB_STEPS, ROW_Y))).toEqual([]);
        frame(pointerAt("pointerUp", PRESS_X + SCRUB_STEPS, ROW_Y));
        focusOn(world, jitter);
        expect([frame(...tapKey(Key.Up)), shown(jitter)]).toEqual([[], [1, "1.00"]]);
    });
});

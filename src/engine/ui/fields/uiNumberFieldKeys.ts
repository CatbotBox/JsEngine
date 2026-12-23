import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {isComposing} from "../text/textComposition";
import {UiEvents} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiNumberField} from "./uiNumberField";
import {editsUncommittedText} from "./uiNumberFieldText";
import {numberFieldText, parsedNumber, steppedNumber} from "./uiNumberValue";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldState} from "../textField/uiTextFieldState";

export const NUMBER_FIELD_SHIFT_STEPS = 10;

const CONSUMED = true;
const NOT_CONSUMED = false;
const STEP_UP = 1;
const STEP_DOWN = -1;
const SINGLE_STEP = 1;
const NO_POSITION = 0;
const BEGINS_GESTURE = true;

function stepDirectionOf(key: Key): number | undefined {
    if (key === Key.Up) return STEP_UP;
    if (key === Key.Down) return STEP_DOWN;
    return undefined;
}

export class UiNumberFieldKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public reportsChangesOf(field: Entity): boolean {
        return this._world.entityManager.hasComponent(field, UiNumberField);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.alt || event.meta) return NOT_CONSUMED;
        const direction = stepDirectionOf(event.key);
        const entityManager = this._world.entityManager;
        if (direction === undefined || !acceptsUiInput(entityManager, focused)) return NOT_CONSUMED;
        const field = entityManager.getComponent<UiNumberField>(focused, UiNumberField);
        const textField = entityManager.getComponent<UiTextField>(focused, UiTextField);
        const state = entityManager.getComponent<UiTextFieldState>(focused, UiTextFieldState);
        if (field === undefined || textField === undefined || state === undefined || isComposing(state)) return NOT_CONSUMED;
        const typed = editsUncommittedText(textField, state) ? parsedNumber(textField.text, field) : undefined;
        const steps = direction * (event.shift ? NUMBER_FIELD_SHIFT_STEPS : SINGLE_STEP);
        if (field.mixed && typed === undefined) {
            this.stepMixed(focused, steps);
            return CONSUMED;
        }
        const value = steppedNumber(typed ?? field.value, steps, field);
        const text = numberFieldText(value, field);
        if (textField.text !== text) textField.text = text;
        if (value !== field.value || field.mixed) {
            field.value = value;
            field.mixed = false;
            this._world.resources.getOrCreate(UiEvents).emit("change", focused, focused, NO_POSITION, NO_POSITION);
        }
        return CONSUMED;
    }

    private stepMixed(field: Entity, steps: number): void {
        const step = this._world.resources.getOrCreate(UiEvents).emit("step", field, field, NO_POSITION, NO_POSITION);
        step.steps = steps;
        step.begins = BEGINS_GESTURE;
    }
}

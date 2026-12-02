import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UiEvents} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {clampedNumber, steppedNumber} from "../fields/uiNumberValue";
import {UiSlider} from "./uiSlider";

export const SLIDER_PAGE_STEPS = 10;

const CONSUMED = true;
const NOT_CONSUMED = false;
const STEP_UP = 1;
const STEP_DOWN = -1;
const NO_POSITION = 0;

function keyedSliderValue(slider: Readonly<UiSlider>, key: Key): number | undefined {
    switch (key) {
        case Key.Left:
        case Key.Down:
            return steppedNumber(slider.value, STEP_DOWN, slider);
        case Key.Right:
        case Key.Up:
            return steppedNumber(slider.value, STEP_UP, slider);
        case Key.PageDown:
            return steppedNumber(slider.value, STEP_DOWN * SLIDER_PAGE_STEPS, slider);
        case Key.PageUp:
            return steppedNumber(slider.value, STEP_UP * SLIDER_PAGE_STEPS, slider);
        case Key.Home:
            return clampedNumber(slider.min, slider);
        case Key.End:
            return clampedNumber(slider.max, slider);
        default:
            return undefined;
    }
}

export class UiSliderKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.alt || event.meta) return NOT_CONSUMED;
        const entityManager = this._world.entityManager;
        if (!acceptsUiInput(entityManager, focused)) return NOT_CONSUMED;
        const slider = entityManager.getComponent<UiSlider>(focused, UiSlider);
        if (slider === undefined) return NOT_CONSUMED;
        const value = keyedSliderValue(slider, event.key);
        if (value === undefined) return NOT_CONSUMED;
        if (value !== slider.value) {
            slider.value = value;
            this._world.resources.getOrCreate(UiEvents).emit("change", focused, focused, NO_POSITION, NO_POSITION);
        }
        return CONSUMED;
    }
}

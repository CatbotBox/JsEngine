import type {UiDragEvent, UiEvents} from "../input/uiEvents";
import type {Entity} from "../../core";

export const SCRUB_THRESHOLD_UNITS = 1;
export const SCRUB_UNITS_PER_STEP = 1;

const NO_STEPS = 0;

export interface UiStepTarget {
    readonly target: Entity;
    readonly index: number;
}

export function draggedSteps(distance: number): number {
    return Math.trunc(distance / SCRUB_UNITS_PER_STEP);
}

export class UiStepGesture {
    private _steps = NO_STEPS;
    private _begins = true;

    public start(): void {
        this._steps = NO_STEPS;
        this._begins = true;
    }

    public dragTo(events: UiEvents, {target, index}: UiStepTarget, drag: UiDragEvent, steps: number): void {
        if (steps === this._steps) return;
        const step = events.emit("step", target, drag.origin, drag.x, drag.y);
        step.index = index;
        step.steps = steps;
        step.begins = this._begins;
        this._steps = steps;
        this._begins = false;
    }
}

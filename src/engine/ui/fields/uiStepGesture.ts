import type {UiDragEvent, UiEvents} from "../input/uiEvents";
import type {Entity} from "../../core";
import type {Modifiers} from "../../input/inputEvent";
import {roundToDecimals} from "./uiNumberValue";

export const SCRUB_THRESHOLD_UNITS = 1;
export const SCRUB_UNITS_PER_STEP = 1;

export const FASTER_SCRUB = 10;
export const FINER_SCRUB = 0.1;

const NORMAL_SCRUB = 1;
const FINER_SCRUB_DECIMALS = 1;
const NO_STEPS = 0;

export interface UiStepTarget {
    readonly target: Entity;
    readonly index: number;
}

function scrubSpeedOf({shift, alt}: Modifiers): number {
    return (shift ? FASTER_SCRUB : NORMAL_SCRUB) * (alt ? FINER_SCRUB : NORMAL_SCRUB);
}

export class UiScrub {
    private _pressX = 0;
    private _x = 0;
    private _speed = NORMAL_SCRUB;
    private _speedFromX = 0;
    private _speedFromSteps = NO_STEPS;
    private _steps = NO_STEPS;
    private _started = false;

    public get started(): boolean {
        return this._started;
    }

    public press(x: number): void {
        this._pressX = this._x = this._speedFromX = x;
        this._speed = NORMAL_SCRUB;
        this._speedFromSteps = this._steps = NO_STEPS;
        this._started = false;
    }

    public passesThreshold(drag: UiDragEvent): boolean {
        return this._started || Math.abs(drag.x - this._pressX) >= SCRUB_THRESHOLD_UNITS;
    }

    public stepsAt(drag: UiDragEvent): number {
        this._started = true;
        const speed = scrubSpeedOf(drag);
        if (speed !== this._speed) {
            this._speed = speed;
            this._speedFromX = this._x;
            this._speedFromSteps = this._steps;
        }
        this._x = drag.x;
        const moved = Math.trunc((drag.x - this._speedFromX) / SCRUB_UNITS_PER_STEP);
        this._steps = roundToDecimals(this._speedFromSteps + moved * speed, FINER_SCRUB_DECIMALS);
        return this._steps;
    }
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

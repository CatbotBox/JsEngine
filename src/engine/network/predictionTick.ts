import {Resource} from "../core/resource";

export const NO_SIMULATED_TICK = 0;

export class PredictionTick extends Resource {
    private _tick = NO_SIMULATED_TICK;
    private _isResimulating = false;

    public get tick(): number {
        return this._tick;
    }

    public get isResimulating(): boolean {
        return this._isResimulating;
    }

    public startStep(tick: number, isResimulating: boolean): void {
        this._tick = tick;
        this._isResimulating = isResimulating;
    }
}

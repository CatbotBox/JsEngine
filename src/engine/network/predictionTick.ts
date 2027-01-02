import {Resource} from "../core/resource";

export const NO_SIMULATED_TICK = 0;

export class PredictionTick extends Resource {
    private _tick = NO_SIMULATED_TICK;
    private _isResimulating = false;
    private readonly _stepListeners = new Set<(tick: number) => void>();

    public get tick(): number {
        return this._tick;
    }

    public get isResimulating(): boolean {
        return this._isResimulating;
    }

    public onStepStarted(listener: (tick: number) => void): void {
        this._stepListeners.add(listener);
    }

    public startStep(tick: number, isResimulating: boolean): void {
        this._tick = tick;
        this._isResimulating = isResimulating;
        for (const listener of this._stepListeners) listener(tick);
    }
}

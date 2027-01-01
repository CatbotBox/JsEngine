import {Ease, ease} from "@jsengine/engine/animation";
import type {GoldCounterConfig} from "../generated/resources";

const NONE = 0;
const COMPLETE = 1;

export class GoldCounter {
    private _fromGold = NONE;
    private _toGold = NONE;
    private _elapsedMs = Number.POSITIVE_INFINITY;

    public get gained(): boolean {
        return this._toGold > this._fromGold;
    }

    public snapTo(gold: number): void {
        this._fromGold = gold;
        this._toGold = gold;
        this._elapsedMs = Number.POSITIVE_INFINITY;
    }

    public follow(gold: number, deltaMs: number, {countMs}: GoldCounterConfig): number {
        this._elapsedMs += deltaMs;
        if (gold !== this._toGold) {
            this._fromGold = this.goldAfter(countMs);
            this._toGold = gold;
            this._elapsedMs = NONE;
        }
        return this.goldAfter(countMs);
    }

    public flashes({flashMs}: GoldCounterConfig): boolean {
        return this._elapsedMs < flashMs;
    }

    private goldAfter(countMs: number): number {
        const progress = Math.min(COMPLETE, this._elapsedMs / countMs);
        return Math.round(this._fromGold + (this._toGold - this._fromGold) * ease(Ease.QuadOut, progress));
    }
}

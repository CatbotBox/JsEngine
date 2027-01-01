import type {World} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import type {MarbleEnding} from "../generated/resources";
import {burstSparkles} from "./effectsLevel";

const NO_MS = 0;
const FIRST_ROUND = 0;

export class EndingFireworks {
    private _round = FIRST_ROUND;
    private _nextInMs = NO_MS;

    public start(): void {
        this._round = FIRST_ROUND;
        this._nextInMs = NO_MS;
    }

    public advance(world: World, ending: MarbleEnding, deltaMs: number): void {
        const origins = ending.burstOriginsUnits;
        if (this._round >= ending.burstRounds || origins.length === FIRST_ROUND) return;
        this._nextInMs -= deltaMs;
        if (this._nextInMs > NO_MS) return;
        const origin = origins[this._round % origins.length];
        burstSparkles(world, ending.burst, {xUnits: Vec.x(origin), yUnits: Vec.y(origin), zUnits: Vec.z(origin)});
        this._round++;
        this._nextInMs += ending.burstGapMs;
    }
}

import type {World} from "@jsengine/engine/core";
import {MarbleMedal, MarbleRecord} from "../generated/resources";
import type {MarbleConfig, MarbleState} from "../generated/resources";
import {playEffect} from "./effectSounds";

const NO_MS = 0;

export class ResultJingles {
    private _newBestPending = false;
    private _newBestInMs = NO_MS;

    public start(world: World, config: MarbleConfig, state: MarbleState): void {
        const medalWon = state.medal !== MarbleMedal.None;
        if (medalWon) playEffect(world, config.sounds.medalWon);
        this._newBestPending = state.record === MarbleRecord.NewBest;
        this._newBestInMs = medalWon ? config.results.jingleGapMs : NO_MS;
        this.advance(world, config, NO_MS);
    }

    public advance(world: World, config: MarbleConfig, deltaMs: number): void {
        if (!this._newBestPending) return;
        this._newBestInMs -= deltaMs;
        if (this._newBestInMs > NO_MS) return;
        this._newBestPending = false;
        playEffect(world, config.sounds.newBest);
    }

    public cancel(): void {
        this._newBestPending = false;
    }
}

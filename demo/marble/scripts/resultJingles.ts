import type {World} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {MarbleMedal, MarbleRecord} from "../generated/config";
import type {MarbleConfig, MarbleState} from "../generated/config";
import {EFFECT_OPTIONS} from "./audioBuses";

const NO_MS = 0;

export class ResultJingles {
    private _newBestPending = false;
    private _newBestInMs = NO_MS;

    public start(world: World, config: MarbleConfig, state: MarbleState): void {
        const medalWon = state.medal !== MarbleMedal.None;
        if (medalWon) this.play(world, config.sounds.medalWon);
        this._newBestPending = state.record === MarbleRecord.NewBest;
        this._newBestInMs = medalWon ? config.results.jingleGapMs : NO_MS;
        this.advance(world, config, NO_MS);
    }

    public advance(world: World, config: MarbleConfig, deltaMs: number): void {
        if (!this._newBestPending) return;
        this._newBestInMs -= deltaMs;
        if (this._newBestInMs > NO_MS) return;
        this._newBestPending = false;
        this.play(world, config.sounds.newBest);
    }

    public cancel(): void {
        this._newBestPending = false;
    }

    private play(world: World, clip: AudioClip | undefined): void {
        if (clip !== undefined) AudioOneShot.play(world, clip, EFFECT_OPTIONS);
    }
}

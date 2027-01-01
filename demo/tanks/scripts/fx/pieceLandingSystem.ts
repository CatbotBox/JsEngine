import {AudioSystem} from "@jsengine/engine/audio";
import {NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {particlesOf, ParticleSystem} from "@jsengine/engine/particles";
import {TanksConfig} from "../../generated/resources";
import {fineArtOf} from "../art/tanksArt";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {burstEffect, shownEffectOf} from "./effects";

const NO_TIME = 0;

export class PieceLandingSystem extends System {
    private _quietMs = NO_TIME;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ParticleSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [AudioSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        const {effects, sounds, feel} = this.world.resources.get(TanksConfig), player = this.world.resources.getOrCreate(TankSoundPlayer), raisesDust = fineArtOf(this.world) !== undefined;
        this._quietMs -= this.world.time.deltaTimeMs;
        for (const {x, y, scale} of particlesOf(this.world).takeLanded(shownEffectOf(this.world, effects.tankExplosion))) {
            if (raisesDust) burstEffect(this.world, effects.pieceLanding, x, y);
            if (this._quietMs > NO_TIME) continue;
            this._quietMs = feel.pieceLandingGapMs;
            player.playAt(this.world, sounds.pieceLanding, x, y, scale);
        }
    }
}

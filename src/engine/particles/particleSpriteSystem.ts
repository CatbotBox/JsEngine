import type {System, SystemCtor} from "../core/system";
import {joinSpriteCrowd, leaveSpriteCrowd} from "../rendering/2d/spriteCrowdSources";
import {ParticleCrowdSystem} from "./particleCrowdSystem";
import type {ParticleLayer} from "./particleEffect";
import {isMeshInSpace} from "./particleEffectFields";
import {ParticleSprites} from "./particleSprites";

export class ParticleSpriteSystem extends ParticleCrowdSystem {
    private _sprites!: ParticleSprites;

    protected override onCreate(): void {
        super.onCreate();
        this._sprites = new ParticleSprites(this.world, this.particles);
    }

    protected override shows(layer: ParticleLayer): boolean {
        return !isMeshInSpace(layer);
    }

    protected override show(): void {
        joinSpriteCrowd(this.world, this._sprites);
    }

    protected override hide(): void {
        leaveSpriteCrowd(this.world, this._sprites);
    }
}

export const PARTICLE_SPRITE_SYSTEMS: readonly SystemCtor<System>[] = [ParticleSpriteSystem];

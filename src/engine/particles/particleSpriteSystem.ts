import type {System, SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {SpriteCrowd} from "../rendering/2d/spriteCrowd";
import {ParticleCrowdSystem} from "./particleCrowdSystem";
import type {ParticleLayer} from "./particleEffect";
import {isMeshInSpace} from "./particleEffectFields";
import type {Particles} from "./particles";
import {ParticleSprites} from "./particleSprites";

export class ParticleSpriteSystem extends ParticleCrowdSystem<SpriteCrowd> {
    protected override crowdOf(world: World, particles: Particles): SpriteCrowd {
        const sprites = new ParticleSprites(world, particles);
        return Object.assign(new SpriteCrowd(), {paintInto: sprites.paintInto.bind(sprites)});
    }

    protected override shows(layer: ParticleLayer): boolean {
        return !isMeshInSpace(layer);
    }
}

export const PARTICLE_SPRITE_SYSTEMS: readonly SystemCtor<System>[] = [ParticleSpriteSystem];

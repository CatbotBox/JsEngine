import type {System, SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {SpriteCrowd} from "../rendering/2d/spriteCrowd";
import {ParticleCrowdSystem} from "./particleCrowdSystem";
import type {Particles} from "./particles";
import {ParticleSprites} from "./particleSprites";

export class ParticleSpriteSystem extends ParticleCrowdSystem {
    protected override crowdOf(world: World, particles: Particles): SpriteCrowd {
        const sprites = new ParticleSprites(world, particles);
        return Object.assign(new SpriteCrowd(), {paintInto: sprites.paintInto.bind(sprites)});
    }
}

export const PARTICLE_SPRITE_SYSTEMS: readonly SystemCtor<System>[] = [ParticleSpriteSystem];

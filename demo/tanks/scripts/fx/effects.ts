import type {World} from "@jsengine/engine/core";
import {particlesOf} from "@jsengine/engine/particles";
import type {BurstOptions, ParticleEffect} from "@jsengine/engine/particles";
import type {TanksEffect} from "../../generated/resources";
import {fineArtOf} from "../art/tanksArt";

const ON_THE_GROUND = 0;

export function shownEffectOf(world: World, effect: TanksEffect): ParticleEffect | undefined {
    return fineArtOf(world)?.effect(effect) ?? effect.effect;
}

export function burstEffect(world: World, effect: TanksEffect, x: number, y: number, options?: BurstOptions): void {
    particlesOf(world).burst(shownEffectOf(world, effect), x, y, ON_THE_GROUND, options);
}

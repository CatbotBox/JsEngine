import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {Mulberry32Random} from "../math/randomSource";
import {Vec} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {ParticleCrowd} from "./particleCrowd";
import type {ParticleBirth, ParticleReport, ParticleSpot} from "./particleCrowd";
import type {ParticleEffect} from "./particleEffect";

export const WORLD_ORIGIN: ParticleSpot = {x: 0, y: 0, z: 0};

export class ShownEffect {
    public readonly crowds: ParticleCrowd[] = [];
    public readonly landings: ParticleReport[] = [];
    public readonly ends: ParticleReport[] = [];
    private readonly _random;
    private _origin = WORLD_ORIGIN;

    public constructor(public readonly effect: ParticleEffect, public readonly followed: Entity | undefined) {
        this._random = new Mulberry32Random(effect.seed);
    }

    public get count(): number {
        let count = 0;
        for (const crowd of this.crowds) count += crowd.count;
        return count;
    }

    public originIn(world: World): ParticleSpot {
        const position = this.followed === undefined ? undefined : world.entityManager.getComponent<LocalToWorld>(this.followed, LocalToWorld)?.position;
        if (position !== undefined) this._origin = {x: Vec.x(position), y: Vec.y(position), z: Vec.z(position)};
        return this._origin;
    }

    public give(layerIndex: number, birth: ParticleBirth): void {
        while (this.crowds.length <= layerIndex) this.crowds.push(new ParticleCrowd());
        this.crowds[layerIndex].give(this.effect.layers[layerIndex], birth, this._random);
    }

    public step(seconds: number): void {
        const layers = this.effect.layers, crowds = this.crowds;
        this.landings.length = this.ends.length = 0;
        if (crowds.length > layers.length) crowds.length = layers.length;
        for (let index = 0; index < crowds.length; index++) crowds[index].step(layers[index], seconds, this);
    }
}

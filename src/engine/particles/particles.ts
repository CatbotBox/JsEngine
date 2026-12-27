import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import {SystemGroup} from "../core/systemGroup";
import type {World} from "../core/world";
import type {ReadonlyVec3} from "../math/types/vec";
import {MS_PER_SECOND} from "../math/units";
import type {Color} from "../rendering/color";
import {PredictionTick} from "../network/predictionTick";
import type {ParticleCrowd, ParticleReport, ParticleSpot} from "./particleCrowd";
import type {ParticleEffect, ParticleLayer} from "./particleEffect";
import {ShownEffect, WORLD_ORIGIN} from "./shownEffect";

const FULL_SPEED = 1;
const UNLIMITED = Number.POSITIVE_INFINITY;
const WHOLE_BURST = 1;
const NO_TICK = -1;
const ONE_STEP = 1;
const AT_LAST_STEP = 0;
const VERSIONS_PER_CHANGE = 2;

export interface BurstOptions {
    readonly color?: Color;
    readonly direction?: ReadonlyVec3;
    readonly countFraction?: number;
    readonly follow?: Entity;
}

export type ParticleCrowdVisitor = (crowd: ParticleCrowd, layer: ParticleLayer, origin: ParticleSpot, stepsBack: number, stepSeconds: number) => void;

const PLAIN_BURST: BurstOptions = {};

function repeatsPredictedStep(world: World): boolean {
    if (world.resources.tryGet(PredictionTick)?.isResimulating !== true) return false;
    for (const system of world.systems()) if (system instanceof SystemGroup && system.resimulatesTicks() && system.updating) return true;
    return false;
}

export class Particles extends Resource {
    public timeScale = FULL_SPEED;
    public simulated = false;
    public mostPerLayer = UNLIMITED;
    private _shown: ShownEffect[] = [];
    private _steppedTick = NO_TICK;
    private _stepSeconds = 0;
    private _changes = 0;

    public constructor(private readonly world: World) {
        super();
    }

    public get shown(): readonly ShownEffect[] {
        return this._shown;
    }

    public get stepSeconds(): number {
        return this._stepSeconds;
    }

    public get stepsBack(): number {
        const {interpolatingTicks, tickCount, tickAlpha} = this.world.time;
        return interpolatingTicks && tickCount === this._steppedTick ? ONE_STEP - tickAlpha : AT_LAST_STEP;
    }

    public get version(): number {
        return this._changes * VERSIONS_PER_CHANGE + this.stepsBack;
    }

    public burst(effect: ParticleEffect | undefined, x: number, y: number, z = 0, options: BurstOptions = PLAIN_BURST): void {
        const layers = effect?.layers ?? [], fraction = options.countFraction ?? WHOLE_BURST;
        for (let index = 0; index < layers.length; index++) this.emit(effect!, index, Math.round(layers[index].burst * fraction), x, y, z, options);
    }

    public emit(effect: ParticleEffect, layerIndex: number, count: number, x: number, y: number, z: number, {color, direction, follow}: BurstOptions): void {
        if (!this.simulated || count <= 0 || repeatsPredictedStep(this.world)) return;
        let shown = this._shown.find(each => each.effect === effect && each.followed === follow);
        if (shown === undefined) this._shown.push(shown = new ShownEffect(effect, follow));
        this._changes++;
        shown.give(layerIndex, {count, mostAlive: Math.min(effect.maxPerLayer, this.mostPerLayer), color, direction, ...(follow === undefined ? {x, y, z} : WORLD_ORIGIN)});
    }

    public visitCrowds(visitor: ParticleCrowdVisitor): void {
        for (const shown of this._shown) {
            const layers = shown.effect.layers, count = Math.min(shown.crowds.length, layers.length), origin = shown.originIn(this.world);
            for (let index = 0; index < count; index++) visitor(shown.crowds[index], layers[index], origin, this.stepsBack, this._stepSeconds);
        }
    }

    public aliveCount(effectOrEvery?: ParticleEffect): number {
        let count = 0;
        for (const shown of this._shown) if (effectOrEvery === undefined || shown.effect === effectOrEvery) count += shown.count;
        return count;
    }

    public takeLanded(effect: ParticleEffect | undefined): readonly ParticleReport[] {
        return this._shown.flatMap(shown => shown.effect === effect ? shown.landings.splice(0) : []);
    }

    public takeEnded(effect: ParticleEffect | undefined): readonly ParticleReport[] {
        return this._shown.flatMap(shown => shown.effect === effect ? shown.ends.splice(0) : []);
    }

    public clear(): void {
        this._changes++;
        this._shown = [];
    }

    public step(milliseconds: number): void {
        this._stepSeconds = milliseconds * this.timeScale / MS_PER_SECOND;
        this._steppedTick = this.world.time.tickCount;
        this._shown = this._shown.filter(shown => shown.followed === undefined || shown.count > 0);
        for (const shown of this._shown) shown.step(this._stepSeconds);
        this._changes++;
    }
}

export function particlesOf(world: World): Particles {
    return world.resources.tryGet(Particles) ?? world.resources.insert(new Particles(world));
}

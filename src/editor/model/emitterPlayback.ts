import type {Entity} from "../../engine/core";
import type {ReadonlyVec3} from "../../engine/math/types/vec";
import {MS_PER_SECOND} from "../../engine/math/units";
import {emitFrom} from "../../engine/particles/particleSystem";
import type {ParticleEffect} from "../../engine/particles/particleEffect";
import type {ParticleEmitter} from "../../engine/particles/particleEmitter";
import type {Particles} from "../../engine/particles/particles";

export interface PlayedEmitter {
    readonly entity: Entity;
    readonly emitter: ParticleEmitter;
    readonly position: () => ReadonlyVec3;
}

const PAUSE_BEFORE_REPEAT_MS = 400;
const NO_TICKS = 0;
const NO_TIME_MS = 0;
const NOTHING_ALIVE = 0;

export function flows(effect: ParticleEffect | undefined): boolean {
    return effect?.layers.some(layer => layer.perSecond > 0) === true;
}

export class EmitterPlayback {
    private _emitters: readonly PlayedEmitter[] = [];
    private _ticks = NO_TICKS;
    private _emptyMs = NO_TIME_MS;

    public constructor(private readonly particles: Particles) {
    }

    public get emitters(): readonly PlayedEmitter[] {
        return this._emitters;
    }

    public get ticks(): number {
        return this._ticks;
    }

    public open(emitters: readonly PlayedEmitter[]): void {
        this._emitters = emitters;
        this.restart();
    }

    public restart(): void {
        this.particles.clear();
        for (const {emitter} of this._emitters) emitter.restart();
        this._ticks = NO_TICKS;
        this._emptyMs = NO_TIME_MS;
    }

    public play(tickMs: number): void {
        this._emptyMs = this.isOver() ? this._emptyMs + tickMs : NO_TIME_MS;
        if (this._emptyMs >= PAUSE_BEFORE_REPEAT_MS) this.restart();
        this.advance(tickMs);
    }

    public step(tickMs: number): void {
        if (this.isOver()) this.restart();
        this.advance(tickMs);
    }

    public advance(tickMs: number): void {
        for (const {emitter, entity, position} of this._emitters) emitFrom(this.particles, emitter, entity, position(), tickMs / MS_PER_SECOND);
        this.particles.step(tickMs);
        this._ticks++;
    }

    private isOver(): boolean {
        return this._ticks > NO_TICKS && !this._emitters.some(({emitter}) => flows(emitter.effect)) && this.particles.aliveCount() === NOTHING_ALIVE;
    }
}

import {Component, Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {SpriteAnimationClip} from "@jsengine/engine/animation";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import type {Int, Rgb} from "@jsengine/engine/scene";
import {SwarmConfig} from "../../generated/config";
import {hashedFraction} from "../arena/starPlacement";
import {SWARM_CATEGORY} from "../componentConventions";

const ANGLE_SALT = 0x51ed270b;
const SPEED_SALT = 0x2f6b1c4d;
const MIN_SPEED_FRACTION = 0.35;

export class Mote extends Component {
    public static readonly category = SWARM_CATEGORY;

    public slot: Int = 0;
}

export interface MoteState {
    clip: SpriteAnimationClip | undefined;
    x: number;
    y: number;
    xUnitsPerSecond: number;
    yUnitsPerSecond: number;
    tint: Rgb;
    ageMs: number;
    lifeMs: number;
}

export class Motes extends Resource {
    public readonly states: MoteState[] = [];
    private _next = 0;
    private _burstSeed = 0;

    public resize(capacity: number): void {
        while (this.states.length < capacity) this.states.push({clip: undefined, x: 0, y: 0, xUnitsPerSecond: 0, yUnitsPerSecond: 0, tint: 0, ageMs: 0, lifeMs: 0});
    }

    public emit(clip: SpriteAnimationClip | undefined, x: number, y: number, xUnitsPerSecond: number, yUnitsPerSecond: number, tint: Rgb, lifeMs: number): void {
        if (this.states.length === 0 || clip === undefined) return;
        const state = this.states[this._next];
        this._next = (this._next + 1) % this.states.length;
        state.clip = clip;
        state.x = x;
        state.y = y;
        state.xUnitsPerSecond = xUnitsPerSecond;
        state.yUnitsPerSecond = yUnitsPerSecond;
        state.tint = tint;
        state.ageMs = 0;
        state.lifeMs = lifeMs;
    }

    public burst(clip: SpriteAnimationClip | undefined, x: number, y: number, count: number, maxUnitsPerSecond: number, tint: Rgb, lifeMs: number): void {
        for (let i = 0; i < count; i++) {
            const seed = this._burstSeed++, angle = hashedFraction(seed, ANGLE_SALT) * FULL_TURN_RAD;
            const speed = maxUnitsPerSecond * (MIN_SPEED_FRACTION + (1 - MIN_SPEED_FRACTION) * hashedFraction(seed, SPEED_SALT));
            this.emit(clip, x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, tint, lifeMs);
        }
    }
}

export function scatterDebris(world: World, x: number, y: number, count: number, tint: Rgb): void {
    const config = world.resources.get(SwarmConfig).motes;
    world.resources.tryGet(Motes)?.burst(config.shard?.clips[0], x, y, count, config.shardUnitsPerSecond, tint, config.shardLifeMs);
}

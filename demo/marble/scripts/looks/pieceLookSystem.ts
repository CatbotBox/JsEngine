import {System} from "@jsengine/engine/core";
import type {EntityQuery, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup, TranslationAfterPhysicsSystem} from "@jsengine/engine/physics";
import {FULL_TURN_RAD, HALF} from "@jsengine/engine/math";
import {fullEffectsShown} from "../effectsLevel";
import {MarbleLookSystem} from "../marbleLook";
import {MarbleConfig, MarbleState} from "../../generated/resources";
import type {PieceLooks} from "../../generated/resources";

const START_MS = 0;

export abstract class PieceLookSystem extends System {
    protected abstract readonly parts: EntityQuery<any, any>;
    protected looks!: PieceLooks;
    protected clockMs = START_MS;
    protected deltaMs = START_MS;
    protected fullEffects = true;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleLookSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TranslationAfterPhysicsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.parts);
    }

    onUpdate(): void {
        if (this.world.resources.get(MarbleState).paused) return;
        this.looks = this.world.resources.get(MarbleConfig).pieceLooks;
        this.deltaMs = this.world.time.deltaTimeMs;
        this.clockMs += this.deltaMs;
        this.fullEffects = fullEffectsShown(this.world);
        this.animate();
    }

    protected abstract animate(): void;

    protected pulse(periodMs: number, phase: number = 0): number {
        return this.fullEffects ? HALF - HALF * Math.cos(FULL_TURN_RAD * (this.clockMs / periodMs - phase)) : HALF;
    }
}

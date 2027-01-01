import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {lerpPackedRgb} from "@jsengine/engine/animation";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup, TranslationAfterPhysicsSystem} from "@jsengine/engine/physics";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition, LocalScale, Parent} from "@jsengine/engine/translation";
import {fullEffectsShown} from "./effectsLevel";
import {JumpPadSystem} from "./jumpPads";
import {JumpPad, JumpSpring} from "./pieceComponents";
import {MarbleConfig, MarbleState} from "../generated/resources";
import type {JumpPads} from "../generated/resources";

const SETTLED_MS = 0;
const WHOLE = 1;
const STILL = 0;
const LOWEST_REST_FRACTION = 0.4;
const PAD_ROWS = {write: {pad: JumpPad}};
const SPRING_ROWS = {read: {parent: Parent, spring: JumpSpring}, write: {position: LocalPosition, scale: LocalScale, mesh: RenderMesh}};

interface SpringRow {
    readonly parent: Readonly<Pick<Parent, "entity">>;
    readonly spring: Readonly<Pick<JumpSpring, "halfUnits" | "restYUnits">>;
    readonly position: LocalPosition;
    readonly scale: LocalScale;
    readonly mesh: RenderMesh;
}

function reboundOf(tuning: JumpPads, remaining: number): number {
    return remaining * remaining * Math.cos(FULL_TURN_RAD * tuning.springBounces * (WHOLE - remaining));
}

export class JumpPadLookSystem extends System {
    private readonly pads = this.createEntityQuery([JumpPad]);
    private readonly springs = this.createEntityQuery([JumpSpring, Parent, LocalPosition, LocalScale, RenderMesh]);
    private _tuning!: JumpPads;
    private _deltaMs = SETTLED_MS;
    private _clockMs = SETTLED_MS;
    private _breath = STILL;
    private _fullEffects = true;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [JumpPadSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TranslationAfterPhysicsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.springs);
    }

    onUpdate(): void {
        if (this.world.resources.get(MarbleState).paused) return;
        const tuning = this._tuning = this.world.resources.get(MarbleConfig).jumpPads;
        this._fullEffects = fullEffectsShown(this.world);
        this._clockMs = (this._clockMs + this.world.time.deltaTimeMs) % tuning.breathMs;
        this._breath = this._fullEffects ? tuning.breathFraction * Math.sin(FULL_TURN_RAD * this._clockMs / tuning.breathMs) : STILL;
        this.springs.stream(SPRING_ROWS).consume(this.pose);
        this._deltaMs = this.world.time.deltaTimeMs;
        this.pads.stream(PAD_ROWS).consume(this.settle);
    }

    private readonly pose = ({parent, spring, position, scale, mesh}: SpringRow): typeof Unchanged | undefined => {
        const pad = this.world.entityManager.getComponent<JumpPad>(parent.entity, JumpPad), tuning = this._tuning;
        if (pad === undefined) return Unchanged;
        const remaining = pad.springRemainingMs / tuning.springMs, rebound = reboundOf(tuning, remaining);
        const half = spring.halfUnits * (WHOLE + this._breath + tuning.springGrowth * rebound), y = Math.max(spring.restYUnits * LOWEST_REST_FRACTION, spring.restYUnits + tuning.springRiseUnits * rebound);
        const color = this._fullEffects ? lerpPackedRgb(tuning.color, tuning.flashColor, remaining) : tuning.color;
        if (scale.x === half && position.y === y && mesh.color === color) return Unchanged;
        scale.x = scale.z = half;
        position.y = y;
        mesh.color = color;
        return undefined;
    };

    private readonly settle = ({pad}: {pad: JumpPad}): typeof Unchanged | undefined => {
        if (pad.springRemainingMs <= SETTLED_MS) return Unchanged;
        pad.springRemainingMs = Math.max(SETTLED_MS, pad.springRemainingMs - this._deltaMs);
        return undefined;
    };
}

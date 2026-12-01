import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {Sprite} from "../rendering/2d/sprite";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import type {TweenKind} from "./tweenClock";
import {lerpPackedRgb} from "./tweenRgb";
import {TweenSpriteTint} from "./tweenSpriteTint";
import type {ReadonlyTweenCurve} from "./tweenCurve";
import {TweenSpriteTintCurve} from "./tweenSpriteTintCurve";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";

const NO_STEP_MS = 0;
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};

interface SpriteTintTweenRow {
    readonly entity: Entity;
    readonly tween: TweenSpriteTint;
    readonly sprite: Sprite;
    readonly curve: ReadonlyTweenCurve | undefined;
}

export class TweenSpriteTintSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenSpriteTint, Sprite]);
    private readonly kind: TweenKind<TweenSpriteTint> = {tweenType: TweenSpriteTint, tweenName: "TweenSpriteTint", curveType: TweenSpriteTintCurve, curveName: "TweenSpriteTintCurve"};
    private updateStepMs = NO_STEP_MS;
    private bufferOrUndefined: EntityCommandBuffer | undefined;

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.tweens);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    onUpdate(): void {
        this.updateStepMs = this.stepMs();
        this.bufferOrUndefined = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.tweens.stream({write: {tween: TweenSpriteTint, sprite: Sprite}, optional: {curve: TweenSpriteTintCurve}}, WITH_ENTITY).consume(this.advance);
    }

    private readonly advance = ({entity, tween, sprite, curve}: SpriteTintTweenRow): typeof Unchanged | undefined => {
        if (!advanceTween(tween, this.updateStepMs)) return Unchanged;
        if (tween.fromCurrent) {
            tween.from = sprite.tint;
            tween.fromCurrent = false;
        }
        sprite.tint = lerpPackedRgb(tween.from, tween.to, easedTweenProgress(tween, curve, this.kind, this.world, entity));
        endTweenIfComplete(tween, curve, entity, this.kind, this.bufferOrUndefined!);
        return undefined;
    };
}

export const TWEEN_SPRITE_TINT_SYSTEMS: readonly SystemCtor<System>[] = [TweenSpriteTintSystem];

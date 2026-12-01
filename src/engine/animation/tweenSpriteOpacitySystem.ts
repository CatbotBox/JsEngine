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
import {lerpOpacity} from "./tweenOpacity";
import {TweenSpriteOpacity} from "./tweenSpriteOpacity";
import type {ReadonlyTweenCurve} from "./tweenCurve";
import {TweenSpriteOpacityCurve} from "./tweenSpriteOpacityCurve";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";

const NO_STEP_MS = 0;
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};

interface SpriteOpacityTweenRow {
    readonly entity: Entity;
    readonly tween: TweenSpriteOpacity;
    readonly sprite: Sprite;
    readonly curve: ReadonlyTweenCurve | undefined;
}

export class TweenSpriteOpacitySystem extends System {
    private readonly tweens = this.createEntityQuery([TweenSpriteOpacity, Sprite]);
    private readonly kind: TweenKind<TweenSpriteOpacity> = {tweenType: TweenSpriteOpacity, tweenName: "TweenSpriteOpacity", curveType: TweenSpriteOpacityCurve, curveName: "TweenSpriteOpacityCurve"};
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
        this.tweens.stream({write: {tween: TweenSpriteOpacity, sprite: Sprite}, optional: {curve: TweenSpriteOpacityCurve}}, WITH_ENTITY).consume(this.advance);
    }

    private readonly advance = ({entity, tween, sprite, curve}: SpriteOpacityTweenRow): typeof Unchanged | undefined => {
        if (!advanceTween(tween, this.updateStepMs)) return Unchanged;
        if (tween.fromCurrent) {
            tween.from = sprite.opacity;
            tween.fromCurrent = false;
        }
        sprite.opacity = lerpOpacity(tween.from, tween.to, easedTweenProgress(tween, curve, this.kind, this.world, entity));
        endTweenIfComplete(tween, curve, entity, this.kind, this.bufferOrUndefined!);
        return undefined;
    };
}

export const TWEEN_SPRITE_OPACITY_SYSTEMS: readonly SystemCtor<System>[] = [TweenSpriteOpacitySystem];

import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {UiImage} from "../ui/uiImage";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import type {TweenKind} from "./tweenClock";
import {lerpPackedRgb} from "./tweenRgb";
import {TweenUiImageTint} from "./tweenUiImageTint";
import type {ReadonlyTweenCurve} from "./tweenCurve";
import {TweenUiImageTintCurve} from "./tweenUiImageTintCurve";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";

const NO_STEP_MS = 0;
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};

interface UiImageTintTweenRow {
    readonly entity: Entity;
    readonly tween: TweenUiImageTint;
    readonly image: UiImage;
    readonly curve: ReadonlyTweenCurve | undefined;
}

export class TweenUiImageTintSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenUiImageTint, UiImage]);
    private readonly kind: TweenKind<TweenUiImageTint> = {tweenType: TweenUiImageTint, tweenName: "TweenUiImageTint", curveType: TweenUiImageTintCurve, curveName: "TweenUiImageTintCurve"};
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
        this.tweens.stream({write: {tween: TweenUiImageTint, image: UiImage}, optional: {curve: TweenUiImageTintCurve}}, WITH_ENTITY).consume(this.advance);
    }

    private readonly advance = ({entity, tween, image, curve}: UiImageTintTweenRow): typeof Unchanged | undefined => {
        if (!advanceTween(tween, this.updateStepMs)) return Unchanged;
        if (tween.fromCurrent) {
            tween.from = image.tint;
            tween.fromCurrent = false;
        }
        image.tint = lerpPackedRgb(tween.from, tween.to, easedTweenProgress(tween, curve, this.kind, this.world, entity));
        endTweenIfComplete(tween, curve, entity, this.kind, this.bufferOrUndefined!);
        return undefined;
    };
}

export const TWEEN_UI_IMAGE_TINT_SYSTEMS: readonly SystemCtor<System>[] = [TweenUiImageTintSystem];

import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {asFloat32Array} from "../math/types/vec";
import {UiOffset} from "../ui/uiOffset";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import type {TweenKind} from "./tweenClock";
import type {ReadonlyTweenCurve} from "./tweenCurve";
import {TweenUiOffset} from "./tweenUiOffset";
import {TweenUiOffsetCurve} from "./tweenUiOffsetCurve";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";

const NO_STEP_MS = 0;
const X = 0;
const Y = 1;
const END = 1;
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};

interface UiOffsetTweenRow {
    readonly entity: Entity;
    readonly tween: TweenUiOffset;
    readonly offset: UiOffset;
    readonly curve: ReadonlyTweenCurve | undefined;
}

export class TweenUiOffsetSystem extends System {
    private readonly tweens = this.createEntityQuery([TweenUiOffset, UiOffset]);
    private readonly kind: TweenKind<TweenUiOffset> = {tweenType: TweenUiOffset, tweenName: "TweenUiOffset", curveType: TweenUiOffsetCurve, curveName: "TweenUiOffsetCurve"};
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
        this.tweens.stream({write: {tween: TweenUiOffset, offset: UiOffset}, optional: {curve: TweenUiOffsetCurve}}, WITH_ENTITY).consume(this.advance);
    }

    private readonly advance = ({entity, tween, offset, curve}: UiOffsetTweenRow): typeof Unchanged | undefined => {
        if (!advanceTween(tween, this.updateStepMs)) return Unchanged;
        const from = asFloat32Array(tween.from), to = asFloat32Array(tween.to);
        if (tween.fromCurrent) {
            from[X] = offset.x;
            from[Y] = offset.y;
            tween.fromCurrent = false;
        }
        const t = easedTweenProgress(tween, curve, this.kind, this.world, entity), remaining = END - t;
        offset.x = remaining * from[X] + t * to[X];
        offset.y = remaining * from[Y] + t * to[Y];
        endTweenIfComplete(tween, curve, entity, this.kind, this.bufferOrUndefined!);
        return undefined;
    };
}

export const TWEEN_UI_OFFSET_SYSTEMS: readonly SystemCtor<System>[] = [TweenUiOffsetSystem];

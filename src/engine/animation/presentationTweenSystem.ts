import type {Component} from "../core/component";
import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {Unchanged} from "../core/entityQueryStream";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import type {System, SystemCtor} from "../core/system";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import type {TweenComponent} from "./tweenComponent";
import type {ReadonlyTweenCurveComponent} from "./tweenCurveComponent";
import {TweenSystem} from "./tweenSystem";
import type {TweenStream} from "./tweenSystem";

interface TweenRow<Tween, Target> {
    readonly entity: Entity;
    readonly tween: Tween;
    readonly target: Target;
    readonly curve: ReadonlyTweenCurveComponent | undefined;
}

export abstract class PresentationTweenSystem<Tween extends TweenComponent, Target extends Component> extends TweenSystem<Tween, Target> {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, TranslationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    protected abstract startFromCurrent(tween: Tween, target: Target): void;

    protected abstract writeAt(tween: Tween, target: Target, t: number): void;

    protected override advanceTweens(stream: TweenStream<Tween, Target>): void {
        stream.consume(this.advance);
    }

    private readonly advance = ({entity, tween, target, curve}: TweenRow<Tween, Target>): typeof Unchanged | undefined => {
        if (!advanceTween(tween, this.updateStepMs)) return Unchanged;
        if (tween.fromCurrent) {
            this.startFromCurrent(tween, target);
            tween.fromCurrent = false;
        }
        this.writeAt(tween, target, easedTweenProgress(tween, curve, this.kind, this.world, entity));
        endTweenIfComplete(tween, curve, entity, this.kind, this.bufferOrUndefined!);
        return undefined;
    };
}

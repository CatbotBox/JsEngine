import type {ComponentCtor} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {entityLabel} from "../core/entityLabel";
import type {World} from "../core/world";
import {Ease, ease} from "./easing";
import type {TweenComponent} from "./tweenComponent";
import type {ReadonlyTweenCurveComponent, TweenCurveComponent} from "./tweenCurveComponent";
import {TweenEnd} from "./tweenEnd";
import {isTweenComplete, tweenProgress} from "./tweenTiming";

const NO_ELAPSED_MS = 0;

export interface TweenKind<T extends TweenComponent> {
    readonly tweenType: ComponentCtor<T>;
    readonly tweenName: string;
    readonly curveType: ComponentCtor<TweenCurveComponent>;
    readonly curveName: string;
}

export function advanceTween(tween: TweenComponent, stepMs: number): boolean {
    if (tween.finished) return false;
    tween.elapsedMs = Math.max(NO_ELAPSED_MS, tween.elapsedMs + stepMs * tween.speed);
    return tween.elapsedMs >= tween.delayMs;
}

function missingCurveError<T extends TweenComponent>(world: World, entity: Entity, kind: TweenKind<T>): Error {
    return new Error(`${entityLabel(world, entity)} has a ${kind.tweenName} with ease Curve but no ${kind.curveName} holding a curve: add a ${kind.curveName} with a curve, or pick another ease`);
}

export function easedTweenProgress<T extends TweenComponent>(tween: T, companion: ReadonlyTweenCurveComponent | undefined, kind: TweenKind<T>, world: World, entity: Entity): number {
    const progress = tweenProgress(tween.elapsedMs, tween.delayMs, tween.durationMs, tween.loop);
    if (tween.ease !== Ease.Curve) return ease(tween.ease, progress);
    const curve = companion?.curve;
    if (curve === undefined) throw missingCurveError(world, entity, kind);
    return curve.evaluate(progress);
}

export function endTweenIfComplete<T extends TweenComponent>(tween: T, companion: ReadonlyTweenCurveComponent | undefined, entity: Entity, kind: TweenKind<T>, buffer: EntityCommandBuffer): void {
    if (!isTweenComplete(tween.elapsedMs, tween.delayMs, tween.durationMs, tween.loop)) return;
    tween.finished = true;
    switch (tween.onComplete) {
        case TweenEnd.RemoveComponent:
            buffer.removeComponent(entity, kind.tweenType);
            if (companion !== undefined) buffer.removeComponent(entity, kind.curveType);
            return;
        case TweenEnd.DestroyEntity:
            buffer.destroyEntity(entity);
            return;
        case TweenEnd.Keep:
            return;
    }
}

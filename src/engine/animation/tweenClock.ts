import type {ComponentCtor} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {ease} from "./easing";
import type {Tween} from "./tween";
import {TweenEnd} from "./tweenEnd";
import {isTweenComplete, tweenProgress} from "./tweenTiming";

const NO_ELAPSED_MS = 0;

export function advanceTween(tween: Tween, stepMs: number): boolean {
    if (tween.finished) return false;
    tween.elapsedMs = Math.max(NO_ELAPSED_MS, tween.elapsedMs + stepMs * tween.speed);
    return tween.elapsedMs >= tween.delayMs;
}

export function easedTweenProgress(tween: Tween): number {
    return ease(tween.ease, tweenProgress(tween.elapsedMs, tween.delayMs, tween.durationMs, tween.loop));
}

export function endTweenIfComplete<T extends Tween>(tween: T, entity: Entity, tweenType: ComponentCtor<T>, buffer: EntityCommandBuffer): void {
    if (!isTweenComplete(tween.elapsedMs, tween.delayMs, tween.durationMs, tween.loop)) return;
    tween.finished = true;
    switch (tween.onComplete) {
        case TweenEnd.RemoveComponent:
            buffer.removeComponent(entity, tweenType);
            return;
        case TweenEnd.DestroyEntity:
            buffer.destroyEntity(entity);
            return;
        case TweenEnd.Keep:
            return;
    }
}

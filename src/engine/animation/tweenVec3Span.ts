import type {ComponentCtor} from "../core/componentType";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import type {ColumnSpan} from "../core/entityQueryStream";
import {asFloat32Array} from "../math/types/vec";
import type {VectorTween} from "./tween";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";

const X = 0;
const Y = 1;
const Z = 2;
const END = 1;

export type Vec3TweenSpan = ColumnSpan<"tween" | "target">;

export function advanceVec3TweenSpan<T extends VectorTween<3>>(span: Vec3TweenSpan, stepMs: number, targetStride: number, buffer: EntityCommandBuffer, tweenType: ComponentCtor<T>): boolean {
    const targets = span.cols.target!, tweens = span.stores.tween!, entities = span.entities;
    let wrote = false;
    for (let i = span.start; i < span.end; i++) {
        const tween = tweens.get(i) as T;
        if (!advanceTween(tween, stepMs)) continue;
        wrote = true;
        const offset = i * targetStride, from = asFloat32Array(tween.from), to = asFloat32Array(tween.to);
        if (tween.fromCurrent) {
            from[X] = targets[offset + X];
            from[Y] = targets[offset + Y];
            from[Z] = targets[offset + Z];
            tween.fromCurrent = false;
        }
        const t = easedTweenProgress(tween), remaining = END - t;
        targets[offset + X] = remaining * from[X] + t * to[X];
        targets[offset + Y] = remaining * from[Y] + t * to[Y];
        targets[offset + Z] = remaining * from[Z] + t * to[Z];
        endTweenIfComplete(tween, entities[i], tweenType, buffer);
    }
    return wrote;
}

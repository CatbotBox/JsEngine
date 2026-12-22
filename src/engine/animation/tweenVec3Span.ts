import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import type {ColumnSpan} from "../core/entityQueryStream";
import type {World} from "../core/world";
import {asFloat32Array} from "../math/types/vec";
import type {VectorTween} from "./tweenComponent";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import type {TweenKind} from "./tweenClock";
import type {TweenCurveComponent} from "./tweenCurveComponent";

const X = 0;
const Y = 1;
const Z = 2;
const END = 1;

export type Vec3TweenSpan = ColumnSpan<"tween" | "target" | "curve">;

export function advanceVec3TweenSpan<T extends VectorTween<3>>(span: Vec3TweenSpan, stepMs: number, targetStride: number, buffer: EntityCommandBuffer, kind: TweenKind<T>, world: World): boolean {
    const targets = span.cols.target!, tweens = span.stores.tween!, curves = span.stores.curve, entities = span.entities;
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
        const curve = curves === undefined ? undefined : curves.get(i) as TweenCurveComponent;
        const t = easedTweenProgress(tween, curve, kind, world, entities[i]), remaining = END - t;
        targets[offset + X] = remaining * from[X] + t * to[X];
        targets[offset + Y] = remaining * from[Y] + t * to[Y];
        targets[offset + Z] = remaining * from[Z] + t * to[Z];
        endTweenIfComplete(tween, curve, entities[i], kind, buffer);
    }
    return wrote;
}

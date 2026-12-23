import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec3} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {startVectorTween, TweenComponent} from "./tweenComponent";
import type {TweenStartOptions} from "./tweenComponent";
import {TweenCurveComponent} from "./tweenCurveComponent";

const NO_START_OPTIONS: TweenStartOptions<ReadonlyVec3> = {};

export class TweenPositionCurve extends TweenCurveComponent {
}

export class TweenPosition extends TweenComponent {
    static readonly requires = [LocalPosition];

    public readonly from: Vec3 = Vec3.alloc();
    public readonly to: Vec3 = Vec3.alloc();

    public static start(writer: EntityWriteOptions, entity: Entity, to: ReadonlyVec3, durationMs: number, options: TweenStartOptions<ReadonlyVec3> = NO_START_OPTIONS): TweenPosition {
        return startVectorTween(writer, entity, new TweenPosition(), TweenPositionCurve, to, durationMs, options);
    }
}

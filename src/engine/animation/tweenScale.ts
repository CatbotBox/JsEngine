import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec3} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {LocalScale} from "../translation/localScale";
import {startVectorTween, TweenComponent} from "./tweenComponent";
import type {TweenStartOptions} from "./tweenComponent";
import {TweenCurveComponent} from "./tweenCurveComponent";

const IDENTITY_SCALE = 1;
const NO_START_OPTIONS: TweenStartOptions<ReadonlyVec3> = {};

export class TweenScaleCurve extends TweenCurveComponent {
}

export class TweenScale extends TweenComponent {
    static readonly requires = [LocalScale];

    public readonly from: Vec3 = Vec3.alloc(IDENTITY_SCALE, IDENTITY_SCALE, IDENTITY_SCALE);
    public readonly to: Vec3 = Vec3.alloc(IDENTITY_SCALE, IDENTITY_SCALE, IDENTITY_SCALE);

    public static start(writer: EntityWriteOptions, entity: Entity, to: ReadonlyVec3, durationMs: number, options: TweenStartOptions<ReadonlyVec3> = NO_START_OPTIONS): TweenScale {
        return startVectorTween(writer, entity, new TweenScale(), TweenScaleCurve, to, durationMs, options);
    }
}

import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec4} from "../math/types/vec";
import type {ReadonlyVec4} from "../math/types/vec";
import {LocalRotation} from "../translation/localRotation";
import {startVectorTween, TweenComponent} from "./tweenComponent";
import type {TweenStartOptions} from "./tweenComponent";
import {TweenCurveComponent} from "./tweenCurveComponent";

const IDENTITY_W = 1;
const NO_START_OPTIONS: TweenStartOptions<ReadonlyVec4> = {};

export class TweenRotationCurve extends TweenCurveComponent {
}

export class TweenRotation extends TweenComponent {
    static readonly requires = [LocalRotation];

    public readonly from: Vec4 = Vec4.alloc(0, 0, 0, IDENTITY_W);
    public readonly to: Vec4 = Vec4.alloc(0, 0, 0, IDENTITY_W);

    public static start(writer: EntityWriteOptions, entity: Entity, to: ReadonlyVec4, durationMs: number, options: TweenStartOptions<ReadonlyVec4> = NO_START_OPTIONS): TweenRotation {
        return startVectorTween(writer, entity, new TweenRotation(), TweenRotationCurve, to, durationMs, options);
    }
}

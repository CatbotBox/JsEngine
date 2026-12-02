import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec2} from "../math/types/vec";
import type {ReadonlyVec} from "../math/types/vec";
import {UiOffset} from "../ui/node/uiOffset";
import {startVectorTween, Tween} from "./tween";
import type {TweenStartOptions} from "./tween";
import {TweenUiOffsetCurve} from "./tweenUiOffsetCurve";

const NO_START_OPTIONS: TweenStartOptions<ReadonlyVec<2>> = {};

export class TweenUiOffset extends Tween {
    static readonly requires = [UiOffset];

    public readonly from: Vec2 = Vec2.alloc();
    public readonly to: Vec2 = Vec2.alloc();

    public static start(writer: EntityWriteOptions, entity: Entity, to: ReadonlyVec<2>, durationMs: number, options: TweenStartOptions<ReadonlyVec<2>> = NO_START_OPTIONS): TweenUiOffset {
        return startVectorTween(writer, entity, new TweenUiOffset(), TweenUiOffsetCurve, to, durationMs, options);
    }
}

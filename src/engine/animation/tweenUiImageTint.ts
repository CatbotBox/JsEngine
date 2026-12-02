import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {WHITE_RGB} from "../rendering/packedRgb";
import {startScalarTween, Tween} from "./tween";
import type {TweenStartOptions} from "./tween";
import {TweenUiImageTintCurve} from "./tweenUiImageTintCurve";

const NO_START_OPTIONS: TweenStartOptions<number> = {};

export class TweenUiImageTint extends Tween {
    public from: number = WHITE_RGB;
    public to: number = WHITE_RGB;

    public static start(writer: EntityWriteOptions, entity: Entity, toRgb: number, durationMs: number, options: TweenStartOptions<number> = NO_START_OPTIONS): TweenUiImageTint {
        return startScalarTween(writer, entity, new TweenUiImageTint(), TweenUiImageTintCurve, toRgb, durationMs, options);
    }
}

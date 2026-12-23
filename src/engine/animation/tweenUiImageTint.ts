import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {WHITE_RGB} from "../rendering/packedRgb";
import {startScalarTween, TweenComponent} from "./tweenComponent";
import type {TweenStartOptions} from "./tweenComponent";
import {TweenCurveComponent} from "./tweenCurveComponent";

const NO_START_OPTIONS: TweenStartOptions<number> = {};

export class TweenUiImageTintCurve extends TweenCurveComponent {
}

export class TweenUiImageTint extends TweenComponent {
    public from: number = WHITE_RGB;
    public to: number = WHITE_RGB;

    public static start(writer: EntityWriteOptions, entity: Entity, toRgb: number, durationMs: number, options: TweenStartOptions<number> = NO_START_OPTIONS): TweenUiImageTint {
        return startScalarTween(writer, entity, new TweenUiImageTint(), TweenUiImageTintCurve, toRgb, durationMs, options);
    }
}

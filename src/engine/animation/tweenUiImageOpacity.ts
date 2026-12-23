import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {startScalarTween, TweenComponent} from "./tweenComponent";
import type {TweenStartOptions} from "./tweenComponent";
import {TweenCurveComponent} from "./tweenCurveComponent";

const OPAQUE = 1;
const NO_START_OPTIONS: TweenStartOptions<number> = {};

export class TweenUiImageOpacityCurve extends TweenCurveComponent {
}

export class TweenUiImageOpacity extends TweenComponent {
    public from = OPAQUE;
    public to = OPAQUE;

    public static start(writer: EntityWriteOptions, entity: Entity, toOpacity: number, durationMs: number, options: TweenStartOptions<number> = NO_START_OPTIONS): TweenUiImageOpacity {
        return startScalarTween(writer, entity, new TweenUiImageOpacity(), TweenUiImageOpacityCurve, toOpacity, durationMs, options);
    }
}

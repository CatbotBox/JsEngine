import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {startScalarTween, TweenComponent} from "./tweenComponent";
import type {TweenStartOptions} from "./tweenComponent";
import {TweenCurveComponent} from "./tweenCurveComponent";

const OPAQUE = 1;
const NO_START_OPTIONS: TweenStartOptions<number> = {};

export class TweenSpriteOpacityCurve extends TweenCurveComponent {
}

export class TweenSpriteOpacity extends TweenComponent {
    public from = OPAQUE;
    public to = OPAQUE;

    public static start(writer: EntityWriteOptions, entity: Entity, toOpacity: number, durationMs: number, options: TweenStartOptions<number> = NO_START_OPTIONS): TweenSpriteOpacity {
        return startScalarTween(writer, entity, new TweenSpriteOpacity(), TweenSpriteOpacityCurve, toOpacity, durationMs, options);
    }
}

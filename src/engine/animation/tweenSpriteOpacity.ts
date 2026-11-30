import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {startScalarTween, Tween} from "./tween";
import type {TweenStartOptions} from "./tween";
import {TweenSpriteOpacityCurve} from "./tweenSpriteOpacityCurve";

const OPAQUE = 1;
const NO_START_OPTIONS: TweenStartOptions<number> = {};

export class TweenSpriteOpacity extends Tween {
    public from = OPAQUE;
    public to = OPAQUE;

    public static start(writer: EntityWriteOptions, entity: Entity, toOpacity: number, durationMs: number, options: TweenStartOptions<number> = NO_START_OPTIONS): TweenSpriteOpacity {
        return startScalarTween(writer, entity, new TweenSpriteOpacity(), TweenSpriteOpacityCurve, toOpacity, durationMs, options);
    }
}

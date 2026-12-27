import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Color} from "../rendering/color";
import {startScalarTween, TweenComponent} from "./tweenComponent";
import type {TweenStartOptions} from "./tweenComponent";
import {TweenCurveComponent} from "./tweenCurveComponent";

const NO_START_OPTIONS: TweenStartOptions<Color> = {};

export class TweenSpriteTintCurve extends TweenCurveComponent {
}

export class TweenSpriteTint extends TweenComponent {
    public from: Color = Color.WHITE;
    public to: Color = Color.WHITE;

    public static start(writer: EntityWriteOptions, entity: Entity, toRgb: Color, durationMs: number, options: TweenStartOptions<Color> = NO_START_OPTIONS): TweenSpriteTint {
        return startScalarTween(writer, entity, new TweenSpriteTint(), TweenSpriteTintCurve, toRgb, durationMs, options);
    }
}

import {Component} from "../core/component";
import type {DeepReadonly} from "../util/tokenUtils";
import type {EaseCurve} from "./easeCurve";

export abstract class TweenCurveComponent extends Component {
    public constructor(public curve: EaseCurve | undefined = undefined) {
        super();
    }
}

export type TweenCurveComponentCtor = new (curve: EaseCurve) => TweenCurveComponent;

export type ReadonlyTweenCurveComponent = DeepReadonly<TweenCurveComponent>;

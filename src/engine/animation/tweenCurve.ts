import {Component} from "../core/component";
import type {DeepReadonly} from "../util/tokenUtils";
import type {EaseCurve} from "./easeCurve";

export abstract class TweenCurve extends Component {
    public constructor(public curve: EaseCurve | undefined = undefined) {
        super();
    }
}

export type TweenCurveCtor = new (curve: EaseCurve) => TweenCurve;

export type ReadonlyTweenCurve = DeepReadonly<TweenCurve>;

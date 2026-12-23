import type {System, SystemCtor} from "../core/system";
import {asFloat32Array} from "../math/types/vec";
import {UiOffset} from "../ui/node/uiOffset";
import {PresentationTweenSystem} from "./presentationTweenSystem";
import {TweenUiOffset, TweenUiOffsetCurve} from "./tweenUiOffset";

const X = 0;
const Y = 1;
const END = 1;

export class TweenUiOffsetSystem extends PresentationTweenSystem<TweenUiOffset, UiOffset> {
    public constructor() {
        super({tweenType: TweenUiOffset, tweenName: "TweenUiOffset", curveType: TweenUiOffsetCurve, curveName: "TweenUiOffsetCurve"}, UiOffset);
    }

    protected override startFromCurrent(tween: TweenUiOffset, offset: UiOffset): void {
        const from = asFloat32Array(tween.from);
        from[X] = offset.x;
        from[Y] = offset.y;
    }

    protected override writeAt(tween: TweenUiOffset, offset: UiOffset, t: number): void {
        const from = asFloat32Array(tween.from), to = asFloat32Array(tween.to), remaining = END - t;
        offset.x = remaining * from[X] + t * to[X];
        offset.y = remaining * from[Y] + t * to[Y];
    }
}

export const TWEEN_UI_OFFSET_SYSTEMS: readonly SystemCtor<System>[] = [TweenUiOffsetSystem];

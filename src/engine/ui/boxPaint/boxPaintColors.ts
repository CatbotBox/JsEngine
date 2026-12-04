import {TextColor} from "../../rendering/textColor";
import {uiBoxBorderColor} from "../node/uiBox";
import type {UiBox} from "../node/uiBox";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import type {UiBoxPaint} from "./uiBoxPaint";

export function hairlineColorOf(paint: Readonly<UiBoxPaint>, boxOrNone: Readonly<UiBox> | undefined, stateBits: number): TextColor {
    const focused = (stateBits & UI_STATE_FOCUSED) !== NO_UI_STATE;
    if (focused && !TextColor.isDefault(paint.focusedHairlineColor)) return paint.focusedHairlineColor;
    if (!TextColor.isDefault(paint.hairlineColor) || boxOrNone === undefined) return paint.hairlineColor;
    return uiBoxBorderColor(boxOrNone, stateBits);
}

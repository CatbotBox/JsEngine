import {TextColor} from "../../rendering/textColor";
import type {UiDropdownTheme} from "./uiDropdownTheme";

export const OPTION_ROW_UNITS = 1;

const MIN_VISIBLE_ROWS = 1;
const TOP_SCROLL = 0;

export function visibleOptionRows(style: Readonly<UiDropdownTheme>, count: number): number {
    return Math.max(MIN_VISIBLE_ROWS, Math.min(count, Math.floor(style.maxVisibleRows)));
}

export function revealedOptionScroll(scrollY: number, index: number, visibleRows: number): number {
    const top = index * OPTION_ROW_UNITS;
    const bottom = top + OPTION_ROW_UNITS;
    const viewHeight = visibleRows * OPTION_ROW_UNITS;
    if (top < scrollY) return Math.max(TOP_SCROLL, top);
    if (bottom > scrollY + viewHeight) return bottom - viewHeight;
    return scrollY;
}

export function optionBackground(highlighted: boolean, style: Readonly<UiDropdownTheme>): TextColor {
    return highlighted ? style.highlightBackground : TextColor.DEFAULT;
}

export function optionForeground(highlighted: boolean, style: Readonly<UiDropdownTheme>): TextColor {
    return highlighted ? style.highlightForeground : style.optionForeground;
}

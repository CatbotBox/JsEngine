import {TextColor} from "../rendering/textColor";
import type {UiBorderStyle} from "./layout/flexStyle";

export const DEFAULT_DROPDOWN_INDICATOR = "\u25BE";
export const DEFAULT_DROPDOWN_VISIBLE_ROWS = 8;
export const DEFAULT_DROPDOWN_OPTION_PADDING_X = 1;

export class UiDropdownStyle {
    public indicator = DEFAULT_DROPDOWN_INDICATOR;
    public indicatorColor: TextColor = TextColor.DEFAULT;
    public popupBackground: TextColor = TextColor.BLACK;
    public popupBorder: UiBorderStyle = "single";
    public popupBorderColor: TextColor = TextColor.DEFAULT;
    public optionForeground: TextColor = TextColor.DEFAULT;
    public highlightBackground: TextColor = TextColor.BLUE;
    public highlightForeground: TextColor = TextColor.BRIGHT_WHITE;
    public optionPaddingX = DEFAULT_DROPDOWN_OPTION_PADDING_X;
    public maxVisibleRows = DEFAULT_DROPDOWN_VISIBLE_ROWS;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
}

export function sameDropdownStyle(a: Readonly<UiDropdownStyle>, b: Readonly<UiDropdownStyle>): boolean {
    return a.indicator === b.indicator && a.indicatorColor === b.indicatorColor && a.popupBackground === b.popupBackground
        && a.popupBorder === b.popupBorder && a.popupBorderColor === b.popupBorderColor && a.optionForeground === b.optionForeground
        && a.highlightBackground === b.highlightBackground && a.highlightForeground === b.highlightForeground
        && a.optionPaddingX === b.optionPaddingX && a.maxVisibleRows === b.maxVisibleRows && a.disabledColor === b.disabledColor;
}

export function copyDropdownStyle(target: UiDropdownStyle, source: Readonly<UiDropdownStyle>): void {
    target.indicator = source.indicator;
    target.indicatorColor = source.indicatorColor;
    target.popupBackground = source.popupBackground;
    target.popupBorder = source.popupBorder;
    target.popupBorderColor = source.popupBorderColor;
    target.optionForeground = source.optionForeground;
    target.highlightBackground = source.highlightBackground;
    target.highlightForeground = source.highlightForeground;
    target.optionPaddingX = source.optionPaddingX;
    target.maxVisibleRows = source.maxVisibleRows;
    target.disabledColor = source.disabledColor;
}

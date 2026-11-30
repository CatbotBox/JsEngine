import {TextColor} from "../rendering/textColor";
import type {UiBorderStyle} from "./layout/flexStyle";

export const DEFAULT_TOOLTIP_DELAY_SECONDS = 0.5;
export const DEFAULT_TOOLTIP_MAX_WIDTH_UNITS = 40;
export const DEFAULT_TOOLTIP_PADDING_X = 1;

export class UiTooltipStyle {
    public background: TextColor = TextColor.BRIGHT_YELLOW;
    public foreground: TextColor = TextColor.BLACK;
    public border: UiBorderStyle = "none";
    public borderColor: TextColor = TextColor.DEFAULT;
    public paddingX = DEFAULT_TOOLTIP_PADDING_X;
    public paddingY = 0;
    public delaySeconds = DEFAULT_TOOLTIP_DELAY_SECONDS;
    public maxWidth = DEFAULT_TOOLTIP_MAX_WIDTH_UNITS;
}

export function sameTooltipStyle(a: Readonly<UiTooltipStyle>, b: Readonly<UiTooltipStyle>): boolean {
    return a.background === b.background && a.foreground === b.foreground && a.border === b.border && a.borderColor === b.borderColor
        && a.paddingX === b.paddingX && a.paddingY === b.paddingY && a.delaySeconds === b.delaySeconds && a.maxWidth === b.maxWidth;
}

export function copyTooltipStyle(target: UiTooltipStyle, source: Readonly<UiTooltipStyle>): void {
    target.background = source.background;
    target.foreground = source.foreground;
    target.border = source.border;
    target.borderColor = source.borderColor;
    target.paddingX = source.paddingX;
    target.paddingY = source.paddingY;
    target.delaySeconds = source.delaySeconds;
    target.maxWidth = source.maxWidth;
}

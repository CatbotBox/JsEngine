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

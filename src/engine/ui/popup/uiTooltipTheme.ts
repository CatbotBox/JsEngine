import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

export const DEFAULT_TOOLTIP_DELAY_SECONDS = 0.5;
export const DEFAULT_TOOLTIP_MAX_WIDTH_UNITS = 40;
export const DEFAULT_TOOLTIP_PADDING_X = 1;

export const UI_TOOLTIP_THEME_RESOURCE_NAME = "UiTooltipTheme";

export class UiTooltipTheme extends Resource {
    public background: TextColor = TextColor.BRIGHT_YELLOW;
    public foreground: TextColor = TextColor.BLACK;
    public border: UiBorderStyle = "none";
    public borderColor: TextColor = TextColor.DEFAULT;
    public paddingX = DEFAULT_TOOLTIP_PADDING_X;
    public paddingY = 0;
    public delaySeconds = DEFAULT_TOOLTIP_DELAY_SECONDS;
    public maxWidth = DEFAULT_TOOLTIP_MAX_WIDTH_UNITS;
}

let builtInTooltipTheme: UiTooltipTheme | undefined;

export function builtInUiTooltipTheme(): Readonly<UiTooltipTheme> {
    return builtInTooltipTheme ??= new UiTooltipTheme();
}

export function tooltipThemeOf(world: World): Readonly<UiTooltipTheme> {
    return world.resources.tryGet(UiTooltipTheme) ?? builtInUiTooltipTheme();
}

export class UiTooltipThemeWatch extends UiThemeWatch<UiTooltipTheme> {
    public constructor() {
        super(builtInUiTooltipTheme());
    }
}

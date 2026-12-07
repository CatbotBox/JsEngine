import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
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

const WINDOW_TOOLTIP_PADDING_Y_ROWS = 0.25;

const BUILT_IN_TOOLTIP_THEMES: UiLookThemes<UiTooltipTheme> = {};

function windowTooltipFields(): Partial<UiTooltipTheme> {
    const colors = uiWindowColors();
    return {background: colors.raised, foreground: colors.text, border: "none", borderColor: colors.line, paddingY: WINDOW_TOOLTIP_PADDING_Y_ROWS};
}

export function builtInUiTooltipTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiTooltipTheme> {
    return builtInLookTheme(BUILT_IN_TOOLTIP_THEMES, look, UiTooltipTheme, windowTooltipFields);
}

export function tooltipThemeOf(world: World): Readonly<UiTooltipTheme> {
    return world.resources.tryGet(UiTooltipTheme) ?? builtInUiTooltipTheme(uiLookOf(world));
}

export class UiTooltipThemeWatch extends UiThemeWatch<UiTooltipTheme> {
    public constructor() {
        super(builtInUiTooltipTheme());
    }
}

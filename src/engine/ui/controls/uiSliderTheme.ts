import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import {UiThemeWatch} from "../uiThemeWatch";

export const DEFAULT_SLIDER_TRACK_COLUMNS = 10;

export const UI_SLIDER_THEME_RESOURCE_NAME = "UiSliderTheme";

export class UiSliderTheme extends Resource {
    public trackColumns = DEFAULT_SLIDER_TRACK_COLUMNS;
    public fillColor: TextColor = TextColor.DEFAULT;
    public trackColor: TextColor = TextColor.BRIGHT_BLACK;
    public thumbColor: TextColor = TextColor.BRIGHT_WHITE;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
}

const BUILT_IN_SLIDER_THEMES: UiLookThemes<UiSliderTheme> = {};

function windowSliderFields(): Partial<UiSliderTheme> {
    const colors = uiWindowColors();
    return {fillColor: colors.accent, trackColor: colors.muted, thumbColor: colors.text, disabledColor: colors.disabledText};
}

export function builtInUiSliderTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiSliderTheme> {
    return builtInLookTheme(BUILT_IN_SLIDER_THEMES, look, UiSliderTheme, windowSliderFields);
}

export function sliderThemeOf(world: World): Readonly<UiSliderTheme> {
    return world.resources.tryGet(UiSliderTheme) ?? builtInUiSliderTheme(uiLookOf(world));
}

export class UiSliderThemeWatch extends UiThemeWatch<UiSliderTheme> {
    public constructor() {
        super(builtInUiSliderTheme());
    }
}

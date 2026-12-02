import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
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

let builtInSliderTheme: UiSliderTheme | undefined;

export function builtInUiSliderTheme(): Readonly<UiSliderTheme> {
    return builtInSliderTheme ??= new UiSliderTheme();
}

export function sliderThemeOf(world: World): Readonly<UiSliderTheme> {
    return world.resources.tryGet(UiSliderTheme) ?? builtInUiSliderTheme();
}

export class UiSliderThemeWatch extends UiThemeWatch<UiSliderTheme> {
    public constructor() {
        super(builtInUiSliderTheme());
    }
}

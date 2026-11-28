import {Resource} from "../core";
import {UiButtonStyle} from "./uiButtonStyle";
import {UiDropdownStyle} from "./uiDropdownStyle";
import {UiSliderStyle} from "./uiSliderStyle";
import {UiToggleStyle} from "./uiToggleStyle";

export const UI_THEME_RESOURCE_NAME = "UiTheme";

export class UiTheme extends Resource {
    public button = new UiButtonStyle();
    public toggle = new UiToggleStyle();
    public slider = new UiSliderStyle();
    public dropdown = new UiDropdownStyle();
}

let builtInTheme: UiTheme | undefined;

export function builtInUiTheme(): Readonly<UiTheme> {
    return builtInTheme ??= new UiTheme();
}

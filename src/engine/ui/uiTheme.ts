import {Resource} from "../core";
import {UiButtonStyle} from "./uiButtonStyle";
import {UiDropdownStyle} from "./uiDropdownStyle";
import {UiListStyle} from "./uiListStyle";
import {UiModalStyle} from "./uiModalStyle";
import {UiSliderStyle} from "./uiSliderStyle";
import {UiToggleStyle} from "./uiToggleStyle";
import {UiTooltipStyle} from "./uiTooltipStyle";

export const UI_THEME_RESOURCE_NAME = "UiTheme";

export class UiTheme extends Resource {
    public button = new UiButtonStyle();
    public toggle = new UiToggleStyle();
    public slider = new UiSliderStyle();
    public dropdown = new UiDropdownStyle();
    public modal = new UiModalStyle();
    public tooltip = new UiTooltipStyle();
    public list = new UiListStyle();
}

let builtInTheme: UiTheme | undefined;

export function builtInUiTheme(): Readonly<UiTheme> {
    return builtInTheme ??= new UiTheme();
}

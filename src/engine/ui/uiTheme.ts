import {Resource} from "../core";
import {UiButtonStyle} from "./uiButtonStyle";
import {UiToggleStyle} from "./uiToggleStyle";

export const UI_THEME_RESOURCE_NAME = "UiTheme";

export class UiTheme extends Resource {
    public button = new UiButtonStyle();
    public toggle = new UiToggleStyle();
}

let builtInTheme: UiTheme | undefined;

export function builtInUiTheme(): Readonly<UiTheme> {
    return builtInTheme ??= new UiTheme();
}

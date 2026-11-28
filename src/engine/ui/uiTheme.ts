import {Resource} from "../core";
import {UiButtonStyle} from "./uiButtonStyle";

export const UI_THEME_RESOURCE_NAME = "UiTheme";

export class UiTheme extends Resource {
    public button = new UiButtonStyle();
}

let builtInTheme: UiTheme | undefined;

export function builtInUiTheme(): Readonly<UiTheme> {
    return builtInTheme ??= new UiTheme();
}

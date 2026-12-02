import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {UiThemeWatch} from "../uiThemeWatch";

export type UiToggleLook = "checkbox" | "switch";

export const UI_TOGGLE_LOOKS: Readonly<Record<UiToggleLook, UiToggleLook>> = {checkbox: "checkbox", switch: "switch"};

export const UI_TOGGLE_THEME_RESOURCE_NAME = "UiToggleTheme";

export class UiToggleTheme extends Resource {
    public look: UiToggleLook = UI_TOGGLE_LOOKS.checkbox;
    public onColor: TextColor = TextColor.BRIGHT_GREEN;
    public offColor: TextColor = TextColor.DEFAULT;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
}

let builtInToggleTheme: UiToggleTheme | undefined;

export function builtInUiToggleTheme(): Readonly<UiToggleTheme> {
    return builtInToggleTheme ??= new UiToggleTheme();
}

export function toggleThemeOf(world: World): Readonly<UiToggleTheme> {
    return world.resources.tryGet(UiToggleTheme) ?? builtInUiToggleTheme();
}

export class UiToggleThemeWatch extends UiThemeWatch<UiToggleTheme> {
    public constructor() {
        super(builtInUiToggleTheme());
    }
}

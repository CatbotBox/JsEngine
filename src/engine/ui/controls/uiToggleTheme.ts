import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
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

const BUILT_IN_TOGGLE_THEMES: UiLookThemes<UiToggleTheme> = {};

function windowToggleFields(): Partial<UiToggleTheme> {
    const colors = uiWindowColors();
    return {look: UI_TOGGLE_LOOKS.checkbox, onColor: colors.accent, offColor: colors.muted, disabledColor: colors.disabledText};
}

export function builtInUiToggleTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiToggleTheme> {
    return builtInLookTheme(BUILT_IN_TOGGLE_THEMES, look, UiToggleTheme, windowToggleFields);
}

export function toggleThemeOf(world: World): Readonly<UiToggleTheme> {
    return world.resources.tryGet(UiToggleTheme) ?? builtInUiToggleTheme(uiLookOf(world));
}

export class UiToggleThemeWatch extends UiThemeWatch<UiToggleTheme> {
    public constructor() {
        super(builtInUiToggleTheme());
    }
}

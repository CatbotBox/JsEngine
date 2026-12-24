import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";

export const UI_RICH_TEXT_THEME_RESOURCE_NAME = "UiRichTextTheme";

export class UiRichTextTheme extends Resource {
    public linkForeground: TextColor = TextColor.BRIGHT_CYAN;
    public hoveredLinkForeground: TextColor = TextColor.DEFAULT;
    public pressedLinkForeground: TextColor = TextColor.DEFAULT;
    public focusedLinkForeground: TextColor = TextColor.DEFAULT;
    public hoveredLinkBackground: TextColor = TextColor.BRIGHT_BLACK;
    public pressedLinkBackground: TextColor = TextColor.BLUE;
    public focusedLinkBackground: TextColor = TextColor.MAGENTA;
}

const BUILT_IN_RICH_TEXT_THEMES: UiLookThemes<UiRichTextTheme> = {};

function windowRichTextFields(): Partial<UiRichTextTheme> {
    const colors = uiWindowColors();
    return {
        linkForeground: colors.accent,
        hoveredLinkBackground: colors.selection,
        pressedLinkBackground: colors.strongSelection,
        focusedLinkBackground: colors.strongSelection,
    };
}

export function builtInUiRichTextTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiRichTextTheme> {
    return builtInLookTheme(BUILT_IN_RICH_TEXT_THEMES, look, UiRichTextTheme, windowRichTextFields);
}

export function richTextThemeOf(world: World): Readonly<UiRichTextTheme> {
    return world.resources.tryGet(UiRichTextTheme) ?? builtInUiRichTextTheme(uiLookOf(world));
}

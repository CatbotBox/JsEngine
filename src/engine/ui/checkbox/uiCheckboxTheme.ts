import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import {UiThemeWatch} from "../uiThemeWatch";

export const DEFAULT_CHECKBOX_SIZE_ROWS = 0.72;
export const DEFAULT_CHECKBOX_CORNER_SHARE = 0.18;
export const DEFAULT_CHECKBOX_BORDER_PX = 1;

export class UiCheckboxTheme extends Resource {
    public markColor: TextColor = TextColor.BLACK;
    public emptyColor: TextColor = TextColor.DEFAULT;
    public sizeRows = DEFAULT_CHECKBOX_SIZE_ROWS;
    public cornerShare = DEFAULT_CHECKBOX_CORNER_SHARE;
    public borderPx = DEFAULT_CHECKBOX_BORDER_PX;
}

const BUILT_IN_CHECKBOX_THEMES: UiLookThemes<UiCheckboxTheme> = {};

function windowCheckboxFields(): Partial<UiCheckboxTheme> {
    const colors = uiWindowColors();
    return {markColor: colors.field, emptyColor: colors.field};
}

export function builtInUiCheckboxTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiCheckboxTheme> {
    return builtInLookTheme(BUILT_IN_CHECKBOX_THEMES, look, UiCheckboxTheme, windowCheckboxFields);
}

export function checkboxThemeOf(world: World): Readonly<UiCheckboxTheme> {
    return world.resources.tryGet(UiCheckboxTheme) ?? builtInUiCheckboxTheme(uiLookOf(world));
}

export class UiCheckboxThemeWatch extends UiThemeWatch<UiCheckboxTheme> {
    public constructor() {
        super(builtInUiCheckboxTheme());
    }
}

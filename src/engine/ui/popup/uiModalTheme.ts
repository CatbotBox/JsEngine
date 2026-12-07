import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

export const DEFAULT_MODAL_PADDING_X = 1;
export const DEFAULT_MODAL_GAP = 1;

export const UI_MODAL_THEME_RESOURCE_NAME = "UiModalTheme";

export class UiModalTheme extends Resource {
    public backdrop: TextColor = TextColor.DEFAULT;
    public background: TextColor = TextColor.BLACK;
    public border: UiBorderStyle = "single";
    public borderColor: TextColor = TextColor.DEFAULT;
    public cornerRadius = 0;
    public paddingX = DEFAULT_MODAL_PADDING_X;
    public paddingY = 0;
    public gap = DEFAULT_MODAL_GAP;
}

const WINDOW_MODAL_CORNER_RADIUS_UNITS = 0.75;
const WINDOW_MODAL_PADDING_X_UNITS = 1.5;
const WINDOW_MODAL_PADDING_Y_ROWS = 0.75;
const WINDOW_MODAL_GAP_UNITS = 0.5;

const BUILT_IN_MODAL_THEMES: UiLookThemes<UiModalTheme> = {};

function windowModalFields(): Partial<UiModalTheme> {
    const colors = uiWindowColors();
    return {
        background: colors.panel,
        border: "none",
        borderColor: colors.line,
        cornerRadius: WINDOW_MODAL_CORNER_RADIUS_UNITS,
        paddingX: WINDOW_MODAL_PADDING_X_UNITS,
        paddingY: WINDOW_MODAL_PADDING_Y_ROWS,
        gap: WINDOW_MODAL_GAP_UNITS,
    };
}

export function builtInUiModalTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiModalTheme> {
    return builtInLookTheme(BUILT_IN_MODAL_THEMES, look, UiModalTheme, windowModalFields);
}

export function modalThemeOf(world: World): Readonly<UiModalTheme> {
    return world.resources.tryGet(UiModalTheme) ?? builtInUiModalTheme(uiLookOf(world));
}

export class UiModalThemeWatch extends UiThemeWatch<UiModalTheme> {
    public constructor() {
        super(builtInUiModalTheme());
    }
}

import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_VECTOR_FIELD_THEME_RESOURCE_NAME = "UiVectorFieldTheme";
export const DEFAULT_VECTOR_LABEL_GAP_COLUMNS = 1;
export const DEFAULT_VECTOR_AXIS_GAP_COLUMNS = 1;

const FIELD_BACKGROUND_PALETTE_INDEX = 236;
const FOCUSED_FIELD_BACKGROUND_PALETTE_INDEX = 238;
const LABEL_COLOR_KEYS = ["xLabelColor", "yLabelColor", "zLabelColor", "wLabelColor"] as const;

export class UiVectorFieldTheme extends Resource {
    public xLabelColor: TextColor = TextColor.BRIGHT_RED;
    public yLabelColor: TextColor = TextColor.BRIGHT_GREEN;
    public zLabelColor: TextColor = TextColor.BRIGHT_BLUE;
    public wLabelColor: TextColor = TextColor.BRIGHT_YELLOW;
    public unitColor: TextColor = TextColor.BRIGHT_BLACK;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
    public fieldBackground: TextColor = TextColor.palette(FIELD_BACKGROUND_PALETTE_INDEX);
    public focusedFieldBackground: TextColor = TextColor.palette(FOCUSED_FIELD_BACKGROUND_PALETTE_INDEX);
    public labelGap = DEFAULT_VECTOR_LABEL_GAP_COLUMNS;
    public axisGap = DEFAULT_VECTOR_AXIS_GAP_COLUMNS;
}

const BUILT_IN_VECTOR_FIELD_THEMES: UiLookThemes<UiVectorFieldTheme> = {};

function windowVectorFieldFields(): Partial<UiVectorFieldTheme> {
    const colors = uiWindowColors();
    return {
        xLabelColor: colors.axisX,
        yLabelColor: colors.axisY,
        zLabelColor: colors.axisZ,
        wLabelColor: colors.warning,
        unitColor: colors.muted,
        disabledColor: colors.disabledText,
        fieldBackground: colors.raised,
        focusedFieldBackground: colors.selection,
    };
}

export function builtInUiVectorFieldTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiVectorFieldTheme> {
    return builtInLookTheme(BUILT_IN_VECTOR_FIELD_THEMES, look, UiVectorFieldTheme, windowVectorFieldFields);
}

export function vectorFieldThemeOf(world: World): Readonly<UiVectorFieldTheme> {
    return world.resources.tryGet(UiVectorFieldTheme) ?? builtInUiVectorFieldTheme(uiLookOf(world));
}

export function vectorLabelColor(theme: Readonly<UiVectorFieldTheme>, axis: number): TextColor {
    return theme[LABEL_COLOR_KEYS[axis]];
}

export class UiVectorFieldThemeWatch extends UiThemeWatch<UiVectorFieldTheme> {
    public constructor() {
        super(builtInUiVectorFieldTheme());
    }
}

import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import type {Rgb} from "../../scene/fieldTypeAliases";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_COLOR_FIELD_THEME_RESOURCE_NAME = "UiColorFieldTheme";
export const DEFAULT_COLOR_SWATCH_COLUMNS = 2;
export const DEFAULT_COLOR_SWATCH_GAP_COLUMNS = 1;
export const DEFAULT_COLOR_LABEL_GAP_COLUMNS = 1;
export const DEFAULT_COLOR_SQUARE_COLUMNS = 16;
export const DEFAULT_COLOR_SQUARE_ROWS = 8;
export const DEFAULT_COLOR_STRIP_COLUMNS = 2;
export const DEFAULT_COLOR_PICKER_GAP_COLUMNS = 1;
export const DEFAULT_COLOR_MARKER_DARK: Rgb = 0x000000;
export const DEFAULT_COLOR_MARKER_LIGHT: Rgb = 0xFFFFFF;

const HEX_BACKGROUND_PALETTE_INDEX = 236;
const FOCUSED_HEX_BACKGROUND_PALETTE_INDEX = 238;

export class UiColorFieldTheme extends Resource {
    public swatchColumns = DEFAULT_COLOR_SWATCH_COLUMNS;
    public swatchGap = DEFAULT_COLOR_SWATCH_GAP_COLUMNS;
    public labelGap = DEFAULT_COLOR_LABEL_GAP_COLUMNS;
    public disabledForeground: TextColor = TextColor.BRIGHT_BLACK;
    public popupBackground: TextColor = TextColor.BLACK;
    public popupBorder: UiBorderStyle = "single";
    public popupBorderColor: TextColor = TextColor.DEFAULT;
    public partBorder: UiBorderStyle = "single";
    public partBorderColor: TextColor = TextColor.BRIGHT_BLACK;
    public focusedPartBorderColor: TextColor = TextColor.BRIGHT_WHITE;
    public squareColumns = DEFAULT_COLOR_SQUARE_COLUMNS;
    public squareRows = DEFAULT_COLOR_SQUARE_ROWS;
    public stripColumns = DEFAULT_COLOR_STRIP_COLUMNS;
    public partGap = DEFAULT_COLOR_PICKER_GAP_COLUMNS;
    public hexForeground: TextColor = TextColor.DEFAULT;
    public hexBackground: TextColor = TextColor.palette(HEX_BACKGROUND_PALETTE_INDEX);
    public focusedHexBackground: TextColor = TextColor.palette(FOCUSED_HEX_BACKGROUND_PALETTE_INDEX);
    public markerDark: Rgb = DEFAULT_COLOR_MARKER_DARK;
    public markerLight: Rgb = DEFAULT_COLOR_MARKER_LIGHT;
    public showsHex = true;
}

const BUILT_IN_COLOR_FIELD_THEMES: UiLookThemes<UiColorFieldTheme> = {};

function windowColorFieldFields(): Partial<UiColorFieldTheme> {
    const colors = uiWindowColors();
    return {
        disabledForeground: colors.disabledText,
        popupBackground: colors.raised,
        popupBorder: "none",
        popupBorderColor: colors.line,
        partBorderColor: colors.line,
        focusedPartBorderColor: colors.accent,
        hexForeground: colors.text,
        hexBackground: colors.field,
        focusedHexBackground: colors.selection,
    };
}

export function builtInUiColorFieldTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiColorFieldTheme> {
    return builtInLookTheme(BUILT_IN_COLOR_FIELD_THEMES, look, UiColorFieldTheme, windowColorFieldFields);
}

export function colorFieldThemeOf(world: World): Readonly<UiColorFieldTheme> {
    return world.resources.tryGet(UiColorFieldTheme) ?? builtInUiColorFieldTheme(uiLookOf(world));
}

export class UiColorFieldThemeWatch extends UiThemeWatch<UiColorFieldTheme> {
    public constructor() {
        super(builtInUiColorFieldTheme());
    }
}

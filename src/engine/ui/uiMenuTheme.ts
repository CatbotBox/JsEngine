import {Resource} from "../core";
import {TextColor} from "../rendering/textColor";
import type {UiBorderStyle} from "./layout/flexStyle";

export const UI_MENU_THEME_RESOURCE_NAME = "UiMenuTheme";
export const DEFAULT_MENU_CHECK_GLYPH = "✓";
export const DEFAULT_MENU_SUBMENU_GLYPH = "▸";
export const DEFAULT_MENU_SEPARATOR_GLYPH = "─";
export const DEFAULT_MENU_PADDING_X = 1;

export class UiMenuTheme extends Resource {
    public background: TextColor = TextColor.BLACK;
    public border: UiBorderStyle = "single";
    public borderColor: TextColor = TextColor.DEFAULT;
    public foreground: TextColor = TextColor.DEFAULT;
    public highlightBackground: TextColor = TextColor.BLUE;
    public highlightForeground: TextColor = TextColor.BRIGHT_WHITE;
    public disabledForeground: TextColor = TextColor.BRIGHT_BLACK;
    public shortcutForeground: TextColor = TextColor.DEFAULT;
    public separatorColor: TextColor = TextColor.BRIGHT_BLACK;
    public checkGlyph = DEFAULT_MENU_CHECK_GLYPH;
    public submenuGlyph = DEFAULT_MENU_SUBMENU_GLYPH;
    public separatorGlyph = DEFAULT_MENU_SEPARATOR_GLYPH;
    public paddingX = DEFAULT_MENU_PADDING_X;
    public titleForeground: TextColor = TextColor.DEFAULT;
    public titleHoveredBackground: TextColor = TextColor.BRIGHT_BLACK;
    public titlePaddingX = DEFAULT_MENU_PADDING_X;
}

let builtInMenuTheme: UiMenuTheme | undefined;

export function builtInUiMenuTheme(): Readonly<UiMenuTheme> {
    return builtInMenuTheme ??= new UiMenuTheme();
}

export class UiMenuThemeWatch {
    private readonly _keys = Object.keys(builtInUiMenuTheme()) as (keyof UiMenuTheme)[];
    private readonly _seen: Record<string, unknown> = {};
    private _source: Readonly<UiMenuTheme> | undefined;

    public differs(theme: Readonly<UiMenuTheme>): boolean {
        return theme !== this._source || this._keys.some(key => this._seen[key] !== theme[key]);
    }

    public record(theme: Readonly<UiMenuTheme>): void {
        this._source = theme;
        for (const key of this._keys) this._seen[key] = theme[key];
    }
}

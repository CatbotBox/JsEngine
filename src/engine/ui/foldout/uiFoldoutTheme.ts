import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_FOLDOUT_THEME_RESOURCE_NAME = "UiFoldoutTheme";
export const DEFAULT_FOLDOUT_OPEN_GLYPH = "▾";
export const DEFAULT_FOLDOUT_CLOSED_GLYPH = "▸";
export const DEFAULT_FOLDOUT_GLYPH_GAP = 1;
export const DEFAULT_FOLDOUT_TRAILING_GAP = 1;
export const DEFAULT_FOLDOUT_HEADER_PADDING = 0;

const HEADER_BACKGROUND_PALETTE_INDEX = 236;
const HOVERED_HEADER_BACKGROUND_PALETTE_INDEX = 238;

export class UiFoldoutTheme extends Resource {
    public openGlyph = DEFAULT_FOLDOUT_OPEN_GLYPH;
    public closedGlyph = DEFAULT_FOLDOUT_CLOSED_GLYPH;
    public glyphGap = DEFAULT_FOLDOUT_GLYPH_GAP;
    public trailingGap = DEFAULT_FOLDOUT_TRAILING_GAP;
    public headerPaddingLeft = DEFAULT_FOLDOUT_HEADER_PADDING;
    public headerPaddingRight = DEFAULT_FOLDOUT_HEADER_PADDING;
    public headerPaddingY = DEFAULT_FOLDOUT_HEADER_PADDING;
    public titleForeground: TextColor = TextColor.BRIGHT_WHITE;
    public headerBackground: TextColor = TextColor.palette(HEADER_BACKGROUND_PALETTE_INDEX);
    public hoveredHeaderBackground: TextColor = TextColor.palette(HOVERED_HEADER_BACKGROUND_PALETTE_INDEX);
    public focusedHeaderBackground: TextColor = TextColor.BLUE;
}

let builtInFoldoutTheme: UiFoldoutTheme | undefined;

export function builtInUiFoldoutTheme(): Readonly<UiFoldoutTheme> {
    return builtInFoldoutTheme ??= new UiFoldoutTheme();
}

export function foldoutThemeOf(world: World): Readonly<UiFoldoutTheme> {
    return world.resources.tryGet(UiFoldoutTheme) ?? builtInUiFoldoutTheme();
}

export class UiFoldoutThemeWatch extends UiThemeWatch<UiFoldoutTheme> {
    public constructor() {
        super(builtInUiFoldoutTheme());
    }
}

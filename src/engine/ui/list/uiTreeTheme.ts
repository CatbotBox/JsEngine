import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {builtInLookTheme, UI_LOOKS, uiLookOf} from "../uiLook";
import type {UiLook, UiLookThemes} from "../uiLook";
import {uiWindowColors} from "../uiWindowColors";
import {UiThemeWatch} from "../uiThemeWatch";

export const UI_TREE_THEME_RESOURCE_NAME = "UiTreeTheme";
export const DEFAULT_TREE_DISCLOSURE_COLUMNS = 2;
export const DEFAULT_TREE_BADGE_GAP = 1;
export const DEFAULT_TREE_BADGE_PADDING_X = 0;
export const DEFAULT_TREE_BADGE_MIN_WIDTH = 0;
export const DEFAULT_TREE_BADGE_INSET_Y = 0;
export const DEFAULT_TREE_BADGE_CORNER_RADIUS = 0;

export class UiTreeTheme extends Resource {
    public disclosureColor: TextColor = TextColor.DEFAULT;
    public dropOntoBackground: TextColor = TextColor.CYAN;
    public dropLineColor: TextColor = TextColor.BRIGHT_MAGENTA;
    public renameBackground: TextColor = TextColor.BLACK;
    public disclosureColumns = DEFAULT_TREE_DISCLOSURE_COLUMNS;
    public badgePaddingX = DEFAULT_TREE_BADGE_PADDING_X;
    public badgeMinWidth = DEFAULT_TREE_BADGE_MIN_WIDTH;
    public badgeGap = DEFAULT_TREE_BADGE_GAP;
    public badgeInsetY = DEFAULT_TREE_BADGE_INSET_Y;
    public badgeCornerRadius = DEFAULT_TREE_BADGE_CORNER_RADIUS;
}

const WINDOW_TREE_BADGE_CORNER_RADIUS_UNITS = 0.25;

const BUILT_IN_TREE_THEMES: UiLookThemes<UiTreeTheme> = {};

function windowTreeFields(): Partial<UiTreeTheme> {
    const colors = uiWindowColors();
    return {
        disclosureColor: colors.muted,
        dropOntoBackground: colors.strongSelection,
        dropLineColor: colors.accent,
        renameBackground: colors.field,
        badgeCornerRadius: WINDOW_TREE_BADGE_CORNER_RADIUS_UNITS,
    };
}

export function builtInUiTreeTheme(look: UiLook = UI_LOOKS.terminal): Readonly<UiTreeTheme> {
    return builtInLookTheme(BUILT_IN_TREE_THEMES, look, UiTreeTheme, windowTreeFields);
}

export function treeThemeOf(world: World): Readonly<UiTreeTheme> {
    return world.resources.tryGet(UiTreeTheme) ?? builtInUiTreeTheme(uiLookOf(world));
}

export class UiTreeThemeWatch extends UiThemeWatch<UiTreeTheme> {
    public constructor() {
        super(builtInUiTreeTheme());
    }
}

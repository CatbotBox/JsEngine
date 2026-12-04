import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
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

let builtInTreeTheme: UiTreeTheme | undefined;

export function builtInUiTreeTheme(): Readonly<UiTreeTheme> {
    return builtInTreeTheme ??= new UiTreeTheme();
}

export function treeThemeOf(world: World): Readonly<UiTreeTheme> {
    return world.resources.tryGet(UiTreeTheme) ?? builtInUiTreeTheme();
}

export class UiTreeThemeWatch extends UiThemeWatch<UiTreeTheme> {
    public constructor() {
        super(builtInUiTreeTheme());
    }
}

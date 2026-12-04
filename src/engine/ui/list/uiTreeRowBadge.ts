import type {Entity, World} from "../../core";
import type {TextColor} from "../../rendering/textColor";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {lineWidthUnits} from "../text/textColumns";
import type {UiTextMetrics} from "../text/textMetrics";
import type {UiTreeSource} from "./uiTreeSources";
import {treeThemeOf} from "./uiTreeTheme";
import type {UiTreeTheme} from "./uiTreeTheme";
import {treeLeadingColumns} from "./uiTreeView";
import type {UiTreeKey, UiTreeView} from "./uiTreeView";

export interface UiTreeRowBadge {
    readonly text: string;
    readonly foreground: TextColor;
    readonly background: TextColor;
}

export const NO_TREE_BADGE_COLUMNS = 0;

const PADDED_SIDES = 2;

export function treeBadgeWidth(badge: Readonly<UiTreeRowBadge>, theme: Readonly<UiTreeTheme>, metrics: UiTextMetrics): number {
    return Math.max(theme.badgeMinWidth, lineWidthUnits(badge.text, metrics) + PADDED_SIDES * theme.badgePaddingX);
}

export function treeBadgeColumns(badgeOrNone: Readonly<UiTreeRowBadge> | undefined, theme: Readonly<UiTreeTheme>, metrics: UiTextMetrics): number {
    return badgeOrNone === undefined ? NO_TREE_BADGE_COLUMNS : treeBadgeWidth(badgeOrNone, theme, metrics) + theme.badgeGap;
}

export function treeRowLeadingColumns(view: Readonly<Pick<UiTreeView, "indentColumns">>, depth: number, badgeOrNone: Readonly<UiTreeRowBadge> | undefined, theme: Readonly<UiTreeTheme>, metrics: UiTextMetrics): number {
    return treeLeadingColumns(view, depth, theme.disclosureColumns) + treeBadgeColumns(badgeOrNone, theme, metrics);
}

export function sameTreeBadge(shown: Readonly<UiTreeRowBadge> | undefined, wanted: Readonly<UiTreeRowBadge> | undefined): boolean {
    if (shown === wanted) return true;
    return shown !== undefined && wanted !== undefined && shown.text === wanted.text && shown.foreground === wanted.foreground && shown.background === wanted.background;
}

export function shownTreeRowLeadingColumns(world: World, viewEntity: Entity, view: Readonly<Pick<UiTreeView, "indentColumns">>, sourceOrNone: UiTreeSource | undefined, key: UiTreeKey, depth: number): number {
    return treeRowLeadingColumns(view, depth, sourceOrNone?.badgeOf?.(viewEntity, key), treeThemeOf(world), uiTextMetricsOf(world));
}

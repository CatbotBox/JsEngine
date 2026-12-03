import {EDITOR_CSS_FONT, EDITOR_CSS_ROW_PX} from "./editorCssFont";
import {cssPxAcross, cssPxDown} from "./editorCssLengths";
import {EDITOR_CSS_PX} from "./editorCssShapes";

export const EDITOR_CSS_SPACING_REM = {
    menuBarHeight: 1.9,
    menuBarPaddingX: 0.5,
    menuBarItemPaddingY: 0.1,
    menuBarItemPaddingX: 0.6,
    toolbarHeight: 2.4,
    toolbarPaddingX: 0.75,
    toolbarGroupGap: 0.25,
    buttonPaddingY: 0.2,
    tabHeight: 1.9,
    tabStripPaddingX: 0.25,
    panelHeaderPaddingTop: 0.4,
    panelHeaderPaddingRight: 0.6,
    panelHeaderPaddingBottom: 0.2,
    panelHeaderPaddingLeft: 0.75,
    panelHeaderGap: 0.4,
    panelHeaderButtonPaddingX: 0.5,
    searchMarginTop: 0.2,
    searchMarginX: 0.6,
    searchMarginBottom: 0.4,
    fieldPaddingY: 0.15,
    treeRowHeight: 1.45,
    treeRowPaddingRight: 0.4,
    treeArrowWidth: 1,
    treeRowGap: 0.15,
    sceneBadgePaddingX: 0.3,
    sceneBadgeRadius: 0.25,
    entityHeaderPaddingY: 0.55,
    entityHeaderPaddingX: 0.6,
    entityHeaderGap: 0.45,
    componentHeaderPaddingY: 0.25,
    componentHeaderPaddingRight: 0.4,
    componentHeaderPaddingLeft: 0.3,
    componentTogglePaddingY: 0.1,
    componentTogglePaddingX: 0.2,
    componentBodyPaddingX: 0.6,
    componentBodyPaddingBottom: 0.5,
    fieldRowMarginTop: 0.3,
    fieldColumnGap: 0.5,
    fieldLabelWidth: 6.5,
    fieldPickPaddingX: 0.4,
    panelToolbarPaddingY: 0.3,
    panelToolbarPaddingX: 0.5,
    panelToolbarGap: 0.3,
    panelToolbarButtonPaddingY: 0.05,
    panelToolbarButtonPaddingX: 0.5,
    consoleEntryPaddingY: 0.1,
    consoleEntryPaddingX: 0.6,
    consoleEntryGap: 0.6,
    consoleExpanderWidth: 1,
    folderTreeWidth: 14,
    folderRowPaddingY: 0.1,
    folderRowPaddingX: 0.4,
    folderRowGap: 0.3,
    fileIconMinWidth: 1.9,
    fileIconPaddingX: 0.2,
    fileIconPaddingY: 0.05,
    fileIconFontSize: 0.68,
    projectGridGap: 0.4,
    projectGridPadding: 0.5,
    projectItemWidth: 5.5,
    projectItemPaddingY: 0.35,
    projectItemPaddingX: 0.2,
    projectItemGap: 0.2,
    projectItemIconWidth: 3,
    projectItemIconHeight: 2.4,
    menuSeparatorMarginY: 0.25,
    menuItemPaddingY: 0.2,
    modalPadding: 1,
    modalGap: 0.6,
} as const;

export const EDITOR_CSS_SPACING_PX = {
    hierarchyIndentPerLevel: 14,
    hierarchyBaseIndent: 4,
    menuBarTitleGap: 1,
    consoleFontSize: 12,
    consoleTimeWidth: 84.5,
} as const;

const SIDES = 2;
const NO_PX = 0;
const rem = EDITOR_CSS_SPACING_REM;
const px = EDITOR_CSS_SPACING_PX;
const hairline = EDITOR_CSS_PX.hairline;

function remPx(value: number): number {
    return value * EDITOR_CSS_FONT.sizePx;
}

function lineBoxPx(fontSizeRem: number): number {
    return remPx(fontSizeRem) * EDITOR_CSS_FONT.lineHeight;
}

function centredPaddingPx(outerPx: number, innerPx: number): number {
    return Math.max(NO_PX, (outerPx - innerPx) / SIDES);
}

const buttonOuterPx = EDITOR_CSS_ROW_PX + SIDES * (remPx(rem.buttonPaddingY) + hairline);
const menuBarTitleOuterPx = EDITOR_CSS_ROW_PX + SIDES * remPx(rem.menuBarItemPaddingY);
const treeRowOuterPx = remPx(rem.treeRowHeight) + SIDES * hairline;
const folderRowOuterPx = EDITOR_CSS_ROW_PX + SIDES * remPx(rem.folderRowPaddingY);
const consoleRowOuterPx = px.consoleFontSize * EDITOR_CSS_FONT.lineHeight + SIDES * remPx(rem.consoleEntryPaddingY) + hairline;
const fileIconOuterPx = lineBoxPx(rem.fileIconFontSize) + SIDES * remPx(rem.fileIconPaddingY);
const projectItemOuterPx = SIDES * remPx(rem.projectItemPaddingY) + remPx(rem.projectItemIconHeight) + SIDES * remPx(rem.fileIconPaddingY)
    + remPx(rem.projectItemGap) + EDITOR_CSS_ROW_PX;

export const WINDOW_SPACING = {
    buttonPaddingY: cssPxDown(remPx(rem.buttonPaddingY) + hairline),
    fieldPaddingY: cssPxDown(remPx(rem.fieldPaddingY) + hairline),
    menuBarPaddingX: cssPxAcross(remPx(rem.menuBarPaddingX)),
    menuBarPaddingY: cssPxDown(centredPaddingPx(remPx(rem.menuBarHeight), menuBarTitleOuterPx)),
    menuBarTitleGap: cssPxAcross(px.menuBarTitleGap),
    menuTitlePaddingX: cssPxAcross(remPx(rem.menuBarItemPaddingX)),
    menuTitlePaddingY: cssPxDown(remPx(rem.menuBarItemPaddingY)),
    menuRowPaddingY: cssPxDown(remPx(rem.menuItemPaddingY)),
    menuSeparatorRows: cssPxDown(hairline + SIDES * remPx(rem.menuSeparatorMarginY)),
    menuSeparatorLineRows: cssPxDown(hairline),
    toolbarPaddingX: cssPxAcross(remPx(rem.toolbarPaddingX)),
    toolbarPaddingY: cssPxDown(centredPaddingPx(remPx(rem.toolbarHeight), buttonOuterPx)),
    toolbarGroupGap: cssPxAcross(remPx(rem.toolbarGroupGap)),
    tabPaddingY: cssPxDown(centredPaddingPx(remPx(rem.tabHeight), EDITOR_CSS_ROW_PX)),
    tabStripPaddingX: cssPxAcross(remPx(rem.tabStripPaddingX)),
    panelHeaderPaddingTop: cssPxDown(remPx(rem.panelHeaderPaddingTop)),
    panelHeaderPaddingRight: cssPxAcross(remPx(rem.panelHeaderPaddingRight)),
    panelHeaderPaddingBottom: cssPxDown(remPx(rem.panelHeaderPaddingBottom)),
    panelHeaderPaddingLeft: cssPxAcross(remPx(rem.panelHeaderPaddingLeft)),
    panelHeaderGap: cssPxAcross(remPx(rem.panelHeaderGap)),
    panelHeaderButtonPaddingX: cssPxAcross(remPx(rem.panelHeaderButtonPaddingX)),
    panelHeaderButtonPaddingY: cssPxDown(hairline),
    searchPaddingTop: cssPxDown(remPx(rem.searchMarginTop)),
    searchPaddingX: cssPxAcross(remPx(rem.searchMarginX)),
    searchPaddingBottom: cssPxDown(remPx(rem.searchMarginBottom)),
    treeRowHeight: cssPxDown(treeRowOuterPx),
    treeRowPaddingY: cssPxDown(centredPaddingPx(treeRowOuterPx, EDITOR_CSS_ROW_PX)),
    treeRowPaddingRight: cssPxAcross(remPx(rem.treeRowPaddingRight)),
    hierarchyBaseIndent: cssPxAcross(px.hierarchyBaseIndent),
    hierarchyIndent: cssPxAcross(px.hierarchyIndentPerLevel),
    treeDisclosureColumns: cssPxAcross(remPx(rem.treeArrowWidth + rem.treeRowGap)),
    sceneBadgePaddingX: cssPxAcross(remPx(rem.sceneBadgePaddingX)),
    sceneBadgeRadius: cssPxAcross(remPx(rem.sceneBadgeRadius)),
    sceneBadgeGap: cssPxAcross(remPx(rem.treeRowGap)),
    entityHeaderPaddingX: cssPxAcross(remPx(rem.entityHeaderPaddingX)),
    entityHeaderPaddingY: cssPxDown(remPx(rem.entityHeaderPaddingY)),
    entityHeaderGap: cssPxAcross(remPx(rem.entityHeaderGap)),
    componentHeaderPaddingLeft: cssPxAcross(remPx(rem.componentHeaderPaddingLeft + rem.componentTogglePaddingX)),
    componentHeaderPaddingRight: cssPxAcross(remPx(rem.componentHeaderPaddingRight)),
    componentHeaderPaddingY: cssPxDown(remPx(rem.componentHeaderPaddingY + rem.componentTogglePaddingY)),
    componentBodyPaddingX: cssPxAcross(remPx(rem.componentBodyPaddingX)),
    componentBodyPaddingBottom: cssPxDown(remPx(rem.componentBodyPaddingBottom)),
    fieldRowGap: cssPxDown(remPx(rem.fieldRowMarginTop)),
    fieldColumnGap: cssPxAcross(remPx(rem.fieldColumnGap)),
    fieldLabelWidth: cssPxAcross(remPx(rem.fieldLabelWidth)),
    fieldPickPaddingX: cssPxAcross(remPx(rem.fieldPickPaddingX)),
    panelToolbarPaddingX: cssPxAcross(remPx(rem.panelToolbarPaddingX)),
    panelToolbarPaddingY: cssPxDown(remPx(rem.panelToolbarPaddingY)),
    panelToolbarGap: cssPxAcross(remPx(rem.panelToolbarGap)),
    panelToolbarButtonPaddingX: cssPxAcross(remPx(rem.panelToolbarButtonPaddingX)),
    panelToolbarButtonPaddingY: cssPxDown(remPx(rem.panelToolbarButtonPaddingY) + hairline),
    consoleRowHeight: cssPxDown(consoleRowOuterPx),
    consoleRowPaddingY: cssPxDown(centredPaddingPx(consoleRowOuterPx, EDITOR_CSS_ROW_PX)),
    consoleRowPaddingX: cssPxAcross(remPx(rem.consoleEntryPaddingX)),
    consoleRowGap: cssPxAcross(remPx(rem.consoleEntryGap)),
    consoleMarkerWidth: cssPxAcross(remPx(rem.consoleExpanderWidth)),
    consoleTimeWidth: cssPxAcross(px.consoleTimeWidth),
    folderTreeWidth: cssPxAcross(remPx(rem.folderTreeWidth)),
    folderRowHeight: cssPxDown(folderRowOuterPx),
    folderRowPaddingY: cssPxDown(remPx(rem.folderRowPaddingY)),
    folderRowPaddingX: cssPxAcross(remPx(rem.folderRowPaddingX)),
    folderIndent: cssPxAcross(EDITOR_CSS_FONT.sizePx),
    folderBadgeMinWidth: cssPxAcross(remPx(rem.fileIconMinWidth + SIDES * rem.fileIconPaddingX)),
    folderBadgePaddingX: cssPxAcross(remPx(rem.fileIconPaddingX)),
    folderBadgeGap: cssPxAcross(remPx(rem.folderRowGap)),
    folderBadgeInsetY: cssPxDown(centredPaddingPx(EDITOR_CSS_ROW_PX, fileIconOuterPx)),
    projectGridCellWidth: cssPxAcross(remPx(rem.projectItemWidth + rem.projectGridGap)),
    projectGridRowHeight: cssPxDown(projectItemOuterPx + remPx(rem.projectGridGap)),
    projectGridPadding: cssPxAcross(remPx(rem.projectGridPadding)),
    projectGridPaddingY: cssPxDown(remPx(rem.projectGridPadding)),
    projectItemPaddingX: cssPxAcross(remPx(rem.projectItemPaddingX)),
    projectItemPaddingY: cssPxDown(remPx(rem.projectItemPaddingY)),
    projectItemGap: cssPxDown(remPx(rem.projectItemGap)),
    projectItemIconWidth: cssPxAcross(remPx(rem.projectItemIconWidth + SIDES * rem.fileIconPaddingX)),
    projectItemIconHeight: cssPxDown(remPx(rem.projectItemIconHeight + SIDES * rem.fileIconPaddingY)),
    modalPaddingX: cssPxAcross(remPx(rem.modalPadding)),
    modalPaddingY: cssPxDown(remPx(rem.modalPadding)),
    modalGap: cssPxDown(remPx(rem.modalGap)),
} as const;

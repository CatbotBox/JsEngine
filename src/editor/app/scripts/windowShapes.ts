import {TextColor} from "@jsengine/engine/rendering";
import {pxAcross, pxDown, remAcross, remDown} from "./windowLengths";

export const WINDOW_SHAPES_REM = {
    buttonRadius: 0.3,
    buttonPaddingX: 0.65,
    fieldRadius: 0.25,
    fieldPaddingX: 0.35,
    menuRadius: 0.35,
    menuPadding: 0.25,
    menuItemRadius: 0.2,
    menuItemPaddingX: 0.6,
    menuItemGap: 1.5,
    menuMinWidth: 12,
    colorInputWidth: 3,
    badgeWidth: 3,
    badgeHeight: 2.4,
    badgeRadius: 0.2,
    projectItemRadius: 0.3,
    modalRadius: 0.45,
    tabPaddingLeft: 0.6,
    tabCloseGap: 0.25,
    tabClosePaddingX: 0.3,
} as const;

export const WINDOW_SHAPES_PX = {
    hairline: 1,
    tabUnderline: 2,
    splitter: 5,
} as const;

export const WINDOW_OPACITY = {
    modalBackdrop: 0.45,
    gameStats: 0.72,
    inactiveConsoleFilter: 0.55,
} as const;

export const MODAL_BACKDROP_COLOR = TextColor.packedRgb(0x000000);

export const WINDOW_SHAPES = {
    buttonRadius: remAcross(WINDOW_SHAPES_REM.buttonRadius),
    buttonPaddingX: remAcross(WINDOW_SHAPES_REM.buttonPaddingX),
    fieldRadius: remAcross(WINDOW_SHAPES_REM.fieldRadius),
    fieldPaddingX: remAcross(WINDOW_SHAPES_REM.fieldPaddingX),
    menuRadius: remAcross(WINDOW_SHAPES_REM.menuRadius),
    menuPaddingX: remAcross(WINDOW_SHAPES_REM.menuPadding),
    menuPaddingY: remDown(WINDOW_SHAPES_REM.menuPadding),
    menuItemRadius: remAcross(WINDOW_SHAPES_REM.menuItemRadius),
    menuItemPaddingX: remAcross(WINDOW_SHAPES_REM.menuItemPaddingX),
    menuItemGap: remAcross(WINDOW_SHAPES_REM.menuItemGap),
    menuMinWidth: remAcross(WINDOW_SHAPES_REM.menuMinWidth),
    colorSwatchColumns: Math.round(remAcross(WINDOW_SHAPES_REM.colorInputWidth)),
    badgeWidth: remAcross(WINDOW_SHAPES_REM.badgeWidth),
    badgeHeight: remDown(WINDOW_SHAPES_REM.badgeHeight),
    badgeRadius: remAcross(WINDOW_SHAPES_REM.badgeRadius),
    projectItemRadius: remAcross(WINDOW_SHAPES_REM.projectItemRadius),
    modalRadius: remAcross(WINDOW_SHAPES_REM.modalRadius),
    tabPaddingX: remAcross(WINDOW_SHAPES_REM.tabPaddingLeft),
    tabCloseGap: remAcross(WINDOW_SHAPES_REM.tabCloseGap + WINDOW_SHAPES_REM.tabClosePaddingX),
    tabUnderlineRows: pxDown(WINDOW_SHAPES_PX.tabUnderline),
    splitterThickness: pxAcross(WINDOW_SHAPES_PX.splitter),
} as const;

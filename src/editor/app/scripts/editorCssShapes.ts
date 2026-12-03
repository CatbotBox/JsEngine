import {TextColor} from "@jsengine/engine/rendering";
import {cssPxAcross, cssPxDown, cssRemAcross} from "./editorCssLengths";

export const EDITOR_CSS_REM = {
    buttonRadius: 0.3,
    buttonPaddingX: 0.65,
    fieldRadius: 0.25,
    fieldPaddingX: 0.35,
    menuRadius: 0.35,
    modalRadius: 0.45,
    tabPaddingLeft: 0.6,
    tabCloseGap: 0.25,
    tabClosePaddingX: 0.3,
} as const;

export const EDITOR_CSS_PX = {
    hairline: 1,
    tabUnderline: 2,
    splitter: 5,
} as const;

export const EDITOR_CSS_OPACITY = {
    modalBackdrop: 0.45,
    gameStats: 0.72,
} as const;

export const MODAL_BACKDROP_COLOR = TextColor.packedRgb(0x000000);

export const WINDOW_SHAPES = {
    buttonRadius: cssRemAcross(EDITOR_CSS_REM.buttonRadius),
    buttonPaddingX: cssRemAcross(EDITOR_CSS_REM.buttonPaddingX),
    fieldRadius: cssRemAcross(EDITOR_CSS_REM.fieldRadius),
    fieldPaddingX: cssRemAcross(EDITOR_CSS_REM.fieldPaddingX),
    menuRadius: cssRemAcross(EDITOR_CSS_REM.menuRadius),
    modalRadius: cssRemAcross(EDITOR_CSS_REM.modalRadius),
    tabPaddingX: cssRemAcross(EDITOR_CSS_REM.tabPaddingLeft),
    tabCloseGap: cssRemAcross(EDITOR_CSS_REM.tabCloseGap + EDITOR_CSS_REM.tabClosePaddingX),
    tabUnderlineRows: cssPxDown(EDITOR_CSS_PX.tabUnderline),
    splitterThickness: cssPxAcross(EDITOR_CSS_PX.splitter),
} as const;

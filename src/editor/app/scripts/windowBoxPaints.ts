import {boxPaintOf} from "@jsengine/engine/ui/boxPaint";
import type {UiBoxPaint, UiBoxPaintRule} from "@jsengine/engine/ui/boxPaint";
import {UiButton, UiFoldout, UiModal, UiPopup, UiTabsPart, UiTextField, UiToggle} from "@jsengine/engine/ui";
import {UiToast} from "@jsengine/engine/ui/notice";
import {EditorAppHierarchyStartBadge} from "./components";
import {EditorAppProjectFolders} from "./projectComponents";
import {EditorAppGameStats} from "./menuComponents";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_RULE_COLORS} from "./editorCssColors";
import {EDITOR_CSS_OPACITY, EDITOR_CSS_PX, MODAL_BACKDROP_COLOR} from "./editorCssShapes";

const OUTLINE = {hairlineEdges: "all", hairlinePx: EDITOR_CSS_PX.hairline} as const;
const UNDERLINE = {hairlineEdges: "bottom", hairlinePx: EDITOR_CSS_PX.hairline} as const;

const WINDOW_BOX_OUTLINE: Readonly<UiBoxPaint> = boxPaintOf(OUTLINE);
const WINDOW_BAR_UNDERLINE: Readonly<UiBoxPaint> = boxPaintOf({...UNDERLINE, hairlineColor: css.border});

export function windowBarUnderline(): UiBoxPaint {
    return boxPaintOf(WINDOW_BAR_UNDERLINE);
}

export function windowDialogOutline(): UiBoxPaint {
    return boxPaintOf(WINDOW_BOX_OUTLINE);
}

export function noOutline(): UiBoxPaint {
    return boxPaintOf({});
}

export const WINDOW_BOX_PAINT_RULES: readonly UiBoxPaintRule[] = [
    {type: UiToggle, paint: boxPaintOf({})},
    {type: UiButton, paint: WINDOW_BOX_OUTLINE},
    {type: UiTextField, paint: boxPaintOf({...OUTLINE, hairlineColor: css.border, focusedHairlineColor: css.accent})},
    {type: UiPopup, paint: WINDOW_BOX_OUTLINE},
    {type: UiToast, paint: WINDOW_BOX_OUTLINE},
    {type: EditorAppHierarchyStartBadge, paint: boxPaintOf({...OUTLINE, hairlineColor: css.border})},
    {type: EditorAppProjectFolders, paint: boxPaintOf({hairlineEdges: "right", hairlinePx: EDITOR_CSS_PX.hairline, hairlineColor: css.border})},
    {type: UiTabsPart, paint: boxPaintOf(UNDERLINE)},
    {type: UiFoldout, paint: WINDOW_BAR_UNDERLINE},
    {type: UiModal, paint: boxPaintOf({fillColor: MODAL_BACKDROP_COLOR, fillOpacity: EDITOR_CSS_OPACITY.modalBackdrop})},
    {type: EditorAppGameStats, paint: boxPaintOf({fillColor: EDITOR_CSS_RULE_COLORS.gameStatsBackground, fillOpacity: EDITOR_CSS_OPACITY.gameStats})},
];

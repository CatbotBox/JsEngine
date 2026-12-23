import {boxPaintOf} from "@jsengine/engine/ui/boxPaint";
import type {UiBoxPaint, UiBoxPaintRule} from "@jsengine/engine/ui/boxPaint";
import {UiButton, UiDropdown, UiFoldout, UiModal, UiPopup, UiTabsPart, UiTextField, UiToggle} from "@jsengine/engine/ui";
import {UiToast} from "@jsengine/engine/ui/notice";
import {EditorAppConsoleSearch, EditorAppHierarchyStartBadge} from "./components";
import {EditorAppProjectFolders} from "./projectComponents";
import {EditorAppGameStats} from "./menuComponents";
import {EditorAppEntitySystemsHeading} from "./systemsComponents";
import {WINDOW_COLORS as colors, WINDOW_DETAIL_COLORS, NATIVE_DARK_INPUT_COLORS} from "./windowColors";
import {WINDOW_OPACITY, WINDOW_SHAPES_PX, MODAL_BACKDROP_COLOR} from "./windowShapes";

const OUTLINE = {hairlineEdges: "all", hairlinePx: WINDOW_SHAPES_PX.hairline} as const;
const UNDERLINE = {hairlineEdges: "bottom", hairlinePx: WINDOW_SHAPES_PX.hairline} as const;

const WINDOW_BOX_OUTLINE: Readonly<UiBoxPaint> = boxPaintOf(OUTLINE);
const WINDOW_BAR_UNDERLINE: Readonly<UiBoxPaint> = boxPaintOf({...UNDERLINE, hairlineColor: colors.border});
const WINDOW_FIELD_OUTLINE: Readonly<UiBoxPaint> = boxPaintOf({...OUTLINE, hairlineColor: colors.border, focusedHairlineColor: colors.accent});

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
    {type: UiDropdown, paint: WINDOW_FIELD_OUTLINE},
    {type: UiButton, paint: WINDOW_BOX_OUTLINE},
    {type: EditorAppConsoleSearch, paint: boxPaintOf({...OUTLINE, hairlineColor: NATIVE_DARK_INPUT_COLORS.border, focusedHairlineColor: colors.accent})},
    {type: UiTextField, paint: WINDOW_FIELD_OUTLINE},
    {type: UiPopup, paint: WINDOW_BOX_OUTLINE},
    {type: UiToast, paint: WINDOW_BOX_OUTLINE},
    {type: EditorAppHierarchyStartBadge, paint: boxPaintOf({...OUTLINE, hairlineColor: colors.border})},
    {type: EditorAppProjectFolders, paint: boxPaintOf({hairlineEdges: "right", hairlinePx: WINDOW_SHAPES_PX.hairline, hairlineColor: colors.border})},
    {type: UiTabsPart, paint: boxPaintOf(UNDERLINE)},
    {type: UiFoldout, paint: WINDOW_BAR_UNDERLINE},
    {type: EditorAppEntitySystemsHeading, paint: WINDOW_BAR_UNDERLINE},
    {type: UiModal, paint: boxPaintOf({fillColor: MODAL_BACKDROP_COLOR, fillOpacity: WINDOW_OPACITY.modalBackdrop})},
    {type: EditorAppGameStats, paint: boxPaintOf({fillColor: WINDOW_DETAIL_COLORS.gameStatsBackground, fillOpacity: WINDOW_OPACITY.gameStats})},
];

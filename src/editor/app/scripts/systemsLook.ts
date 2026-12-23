import type {World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {editorAppLookKindOf} from "./editorAppLook";
import {WINDOW_COLORS as colors, WINDOW_DETAIL_COLORS} from "./windowColors";
import {pxAcross, remAcross, remDown} from "./windowLengths";

export interface EditorAppSystemsLook {
    readonly runningColor: TextColor;
    readonly rerunColor: TextColor;
    readonly linkColor: TextColor;
    readonly writeColor: TextColor;
    readonly chipOutlineOrNone: TextColor | undefined;
    readonly chipPaddingX: number;
    readonly chipGap: number;
    readonly chipCornerRadius: number;
    readonly entryPaddingX: number;
    readonly entryPaddingY: number;
    readonly entryLineGap: number;
    readonly entryDividerOrNone: TextColor | undefined;
    readonly headingPaddingX: number;
    readonly headingPaddingY: number;
    readonly placeholderPaddingX: number;
    readonly placeholderPaddingY: number;
    readonly inspectorPaddingX: number;
    readonly inspectorPaddingY: number;
    readonly inspectorLabelWidth: number;
    readonly inspectorColumnGap: number;
    readonly inspectorRowGap: number;
    readonly inspectorSectionMarginTop: number;
    readonly inspectorSectionPaddingTop: number;
    readonly inspectorQueryGap: number;
    readonly inspectorSectionDividerOrNone: TextColor | undefined;
    readonly linkGap: number;
    readonly rowTrailingGap: number;
    readonly timingColumnWidthOrNone: number | undefined;
    sectionTitleText(title: string): string;
}

export const SYSTEMS_REM = {
    entryPaddingY: 0.3,
    entryPaddingX: 0.6,
    accessGap: 0.25,
    accessMarginTop: 0.2,
    chipPaddingX: 0.3,
    headingPaddingY: 0.4,
    headingPaddingX: 0.6,
    placeholderMarginY: 1,
    placeholderMarginX: 0.75,
    inspectorPaddingY: 0.5,
    inspectorPaddingX: 0.75,
    inspectorLabelWidth: 4.5,
    inspectorColumnGap: 0.5,
    inspectorRowMarginTop: 0.25,
    inspectorSectionMarginTop: 0.6,
    inspectorSectionPaddingTop: 0.4,
    queryMarginTop: 0.4,
    linkColumnGap: 0.5,
    rowGap: 0.4,
    timingMinWidth: 4.5,
} as const;

export const SYSTEMS_PX = {
    chipRadius: 3,
} as const;

const rem = SYSTEMS_REM;
const NO_SPACING = 0;
const ONE_COLUMN = 1;
const ONE_ROW = 1;
const CELLS_LABEL_WIDTH = 8;

function upperCaseTitle(title: string): string {
    return title.toUpperCase();
}

function plainTitle(title: string): string {
    return title;
}

export const WINDOW_SYSTEMS_LOOK: EditorAppSystemsLook = {
    runningColor: WINDOW_DETAIL_COLORS.runningSystemState,
    rerunColor: colors.prefab,
    linkColor: colors.accent,
    writeColor: colors.warning,
    chipOutlineOrNone: colors.border,
    chipPaddingX: remAcross(rem.chipPaddingX),
    chipGap: remAcross(rem.accessGap),
    chipCornerRadius: pxAcross(SYSTEMS_PX.chipRadius),
    entryPaddingX: remAcross(rem.entryPaddingX),
    entryPaddingY: remDown(rem.entryPaddingY),
    entryLineGap: remDown(rem.accessMarginTop),
    entryDividerOrNone: colors.border,
    headingPaddingX: remAcross(rem.headingPaddingX),
    headingPaddingY: remDown(rem.headingPaddingY),
    placeholderPaddingX: remAcross(rem.placeholderMarginX),
    placeholderPaddingY: remDown(rem.placeholderMarginY),
    inspectorPaddingX: remAcross(rem.inspectorPaddingX),
    inspectorPaddingY: remDown(rem.inspectorPaddingY),
    inspectorLabelWidth: remAcross(rem.inspectorLabelWidth),
    inspectorColumnGap: remAcross(rem.inspectorColumnGap),
    inspectorRowGap: remDown(rem.inspectorRowMarginTop),
    inspectorSectionMarginTop: remDown(rem.inspectorSectionMarginTop),
    inspectorSectionPaddingTop: remDown(rem.inspectorSectionPaddingTop),
    inspectorQueryGap: remDown(rem.queryMarginTop),
    inspectorSectionDividerOrNone: colors.border,
    linkGap: remAcross(rem.linkColumnGap),
    rowTrailingGap: remAcross(rem.rowGap),
    timingColumnWidthOrNone: remAcross(rem.timingMinWidth),
    sectionTitleText: upperCaseTitle,
};

export const CELLS_SYSTEMS_LOOK: EditorAppSystemsLook = {
    runningColor: TextColor.GREEN,
    rerunColor: TextColor.BRIGHT_BLUE,
    linkColor: TextColor.BRIGHT_CYAN,
    writeColor: TextColor.YELLOW,
    chipOutlineOrNone: undefined,
    chipPaddingX: NO_SPACING,
    chipGap: ONE_COLUMN,
    chipCornerRadius: NO_SPACING,
    entryPaddingX: ONE_COLUMN,
    entryPaddingY: NO_SPACING,
    entryLineGap: NO_SPACING,
    entryDividerOrNone: undefined,
    headingPaddingX: ONE_COLUMN,
    headingPaddingY: NO_SPACING,
    placeholderPaddingX: ONE_COLUMN,
    placeholderPaddingY: NO_SPACING,
    inspectorPaddingX: ONE_COLUMN,
    inspectorPaddingY: NO_SPACING,
    inspectorLabelWidth: CELLS_LABEL_WIDTH,
    inspectorColumnGap: ONE_COLUMN,
    inspectorRowGap: NO_SPACING,
    inspectorSectionMarginTop: ONE_ROW,
    inspectorSectionPaddingTop: NO_SPACING,
    inspectorQueryGap: NO_SPACING,
    inspectorSectionDividerOrNone: undefined,
    linkGap: ONE_COLUMN,
    rowTrailingGap: ONE_COLUMN,
    timingColumnWidthOrNone: undefined,
    sectionTitleText: plainTitle,
};

export function systemsLookOf(world: World): EditorAppSystemsLook {
    return editorAppLookKindOf(world) === "window" ? WINDOW_SYSTEMS_LOOK : CELLS_SYSTEMS_LOOK;
}

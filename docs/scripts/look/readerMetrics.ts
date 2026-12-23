import type {World} from "@jsengine/engine/core";
import {UI_LOOKS, uiLookOf} from "@jsengine/engine/ui";
import type {UiLook} from "@jsengine/engine/ui";
import type {NodePlace} from "./uiNodes";

const UNIT_WIDTH_PX = 8;
const UNIT_HEIGHT_PX = 16;
export const UNIT_ASPECT = UNIT_WIDTH_PX / UNIT_HEIGHT_PX;

export const ROW_PX = 20;
export const COLUMN_PX = ROW_PX * UNIT_ASPECT;
const BODY_TEXT_PX = 17.5;
const BODY_LINE_PX = 28;
const CODE_LINE_PX = 24;
const SMALL_TEXT_PX = 15.5;
const HEADING_TEXT_PX = [46, 28, 21, 17.5];
const HEADING_GAP_PX = [0, 56, 40, 32];
export const HAIRLINE_PX = 1;
const KEY_EDGE_PX = 3;
const KEY_PRESSED_PX = 2;
export const RING_PX = 2;
export const CORNER_PX = 8;
const KEY_CORNER_PX = 5;
const TOUCH_TARGET_PX = 44;
const GRIP_PX = 24;

export const DRAWN_UI_SCALE = ROW_PX / UNIT_HEIGHT_PX;
export const BODY_TEXT_ROWS = BODY_TEXT_PX / ROW_PX;

export interface ReaderMetrics {
    readonly menuColumns: number;
    readonly drawerColumns: number;
    readonly menuShowColumns: number;
    readonly menuShowInset: NodePlace;
    readonly searchColumns: number;
    readonly leastWideRows: number;
    readonly mostTextColumns: number;
    readonly leastTextColumns: number;
    readonly mostOpeningColumns: number;
    readonly marginColumns: number;
    readonly narrowMarginColumns: number;
    readonly topRows: number;
    readonly barRows: number;
    readonly headingScales: readonly number[];
    readonly headingGapRows: readonly number[];
    readonly smallScale: number;
    readonly lineGapRows: number;
    readonly codeLineGapRows: number;
    readonly hairlineRows: number;
    readonly edgeColumns: number;
    readonly edgeRows: number;
    readonly blockGapRows: number;
    readonly afterHeadingRows: number;
    readonly sectionGapRows: number;
    readonly itemGapRows: number;
    readonly cellPaddingRows: number;
    readonly codePaddingRows: number;
    readonly codePaddingColumns: number;
    readonly entryPaddingRows: number;
    readonly touchPaddingRows: number;
    readonly quoteBarColumns: number;
    readonly cornerRadius: number;
    readonly keyCornerRadius: number;
    readonly keyEdgeRows: number;
    readonly keyPressedRows: number;
    readonly keyPaddingColumns: number;
    readonly keyMarginColumns: number;
    readonly codeKeyPaddingColumns: number;
    readonly keysStandOut: boolean;
    readonly ringColumns: number;
    readonly ringRows: number;
    readonly gripColumns: number;
    readonly touchGripColumns: number;
    readonly buttonRows: number;
    readonly touchButtonRows: number;
    readonly buttonPaddingColumns: number;
    readonly buttonGapColumns: number;
    readonly worldGapRows: number;
}

export const DRAWN_METRICS: ReaderMetrics = {
    menuColumns: 27,
    drawerColumns: 31,
    menuShowColumns: 8.6,
    menuShowInset: {x: 1, y: 0.8},
    searchColumns: 68,
    leastWideRows: 24,
    mostTextColumns: 64,
    leastTextColumns: 44,
    mostOpeningColumns: 84,
    marginColumns: 3.5,
    narrowMarginColumns: 2,
    topRows: 2.8,
    barRows: 2.4,
    headingScales: HEADING_TEXT_PX.map(px => px / BODY_TEXT_PX),
    headingGapRows: HEADING_GAP_PX.map(px => px / ROW_PX),
    smallScale: SMALL_TEXT_PX / BODY_TEXT_PX,
    lineGapRows: BODY_LINE_PX / ROW_PX - 1,
    codeLineGapRows: CODE_LINE_PX / ROW_PX - 1,
    hairlineRows: HAIRLINE_PX / ROW_PX,
    edgeColumns: HAIRLINE_PX / COLUMN_PX,
    edgeRows: HAIRLINE_PX / ROW_PX,
    blockGapRows: 0.8,
    afterHeadingRows: 0.6,
    sectionGapRows: 1.2,
    itemGapRows: 0.25,
    cellPaddingRows: 0.5,
    codePaddingRows: 0.8,
    codePaddingColumns: 1.6,
    entryPaddingRows: 0.25,
    touchPaddingRows: 0.6,
    quoteBarColumns: 0.3,
    cornerRadius: CORNER_PX / COLUMN_PX,
    keyCornerRadius: KEY_CORNER_PX / COLUMN_PX,
    keyEdgeRows: KEY_EDGE_PX / ROW_PX,
    keyPressedRows: KEY_PRESSED_PX / ROW_PX,
    keyPaddingColumns: 0.4,
    keyMarginColumns: 0.15,
    codeKeyPaddingColumns: 0.22,
    keysStandOut: true,
    ringColumns: RING_PX / COLUMN_PX,
    ringRows: RING_PX / ROW_PX,
    gripColumns: GRIP_PX / COLUMN_PX,
    touchGripColumns: TOUCH_TARGET_PX / COLUMN_PX,
    buttonRows: 1.6,
    touchButtonRows: TOUCH_TARGET_PX / ROW_PX,
    buttonPaddingColumns: 1.2,
    buttonGapColumns: 0.8,
    worldGapRows: 1.3,
};

export const CELL_METRICS: ReaderMetrics = {
    menuColumns: 28,
    drawerColumns: 34,
    menuShowColumns: 7,
    menuShowInset: {x: 0, y: 0},
    searchColumns: 76,
    leastWideRows: 12,
    mostTextColumns: 74,
    leastTextColumns: 40,
    mostOpeningColumns: 80,
    marginColumns: 2,
    narrowMarginColumns: 2,
    topRows: 1,
    barRows: 1,
    headingScales: [1, 1, 1, 1],
    headingGapRows: [0, 2, 1, 1],
    smallScale: 1,
    lineGapRows: 0,
    codeLineGapRows: 0,
    hairlineRows: 1,
    edgeColumns: 0,
    edgeRows: 0,
    blockGapRows: 1,
    afterHeadingRows: 1,
    sectionGapRows: 1,
    itemGapRows: 0,
    cellPaddingRows: 0,
    codePaddingRows: 0,
    codePaddingColumns: 1,
    entryPaddingRows: 0,
    touchPaddingRows: 0,
    quoteBarColumns: 1,
    cornerRadius: 0,
    keyCornerRadius: 0,
    keyEdgeRows: 0,
    keyPressedRows: 0,
    keyPaddingColumns: 1,
    keyMarginColumns: 0,
    codeKeyPaddingColumns: 1,
    keysStandOut: false,
    ringColumns: 0,
    ringRows: 0,
    gripColumns: 1,
    touchGripColumns: 1,
    buttonRows: 1,
    touchButtonRows: 1,
    buttonPaddingColumns: 1,
    buttonGapColumns: 1,
    worldGapRows: 1,
};

const METRICS_BY_LOOK: Readonly<Record<UiLook, ReaderMetrics>> = {terminal: CELL_METRICS, window: DRAWN_METRICS};

export function readerMetricsOf(world: World): ReaderMetrics {
    return METRICS_BY_LOOK[uiLookOf(world)];
}

export function drawsShapes(world: World): boolean {
    return uiLookOf(world) === UI_LOOKS.window;
}

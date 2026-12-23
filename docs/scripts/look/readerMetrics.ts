import type {World} from "@jsengine/engine/core";
import {UI_LOOKS, uiLookOf} from "@jsengine/engine/ui";
import type {UiLook} from "@jsengine/engine/ui";

export const UNIT_WIDTH_PX = 8;
export const UNIT_HEIGHT_PX = 16;
export const UNIT_ASPECT = UNIT_WIDTH_PX / UNIT_HEIGHT_PX;

const BODY_TEXT_PX = 17;
const ROW_PX = 22;
const CODE_ROW_PX = 18;
const SMALL_TEXT_PX = 15;
const HAIRLINE_PX = 1;

export const DRAWN_UI_SCALE = ROW_PX / UNIT_HEIGHT_PX;
export const BODY_TEXT_ROWS = BODY_TEXT_PX / ROW_PX;

export interface ReaderMetrics {
    readonly menuColumns: number;
    readonly drawerColumns: number;
    readonly searchColumns: number;
    readonly mostTextColumns: number;
    readonly leastTextColumns: number;
    readonly mostStageColumns: number;
    readonly leastStageColumns: number;
    readonly marginColumns: number;
    readonly narrowMarginColumns: number;
    readonly stageLeftColumns: number;
    readonly topRows: number;
    readonly barRows: number;
    readonly headingScales: readonly number[];
    readonly codeScale: number;
    readonly smallScale: number;
    readonly hairlineRows: number;
    readonly edgeColumns: number;
    readonly edgeRows: number;
    readonly blockGapRows: number;
    readonly sectionGapRows: number;
    readonly itemGapRows: number;
    readonly headingGapRows: readonly number[];
    readonly headingLineGapRows: number;
    readonly codePaddingRows: number;
    readonly entryPaddingRows: number;
    readonly touchPaddingRows: number;
    readonly markColumns: number;
    readonly cornerRadius: number;
    readonly stageGapRows: number;
    readonly buttonRows: number;
    readonly touchButtonRows: number;
    readonly controlRows: number;
    readonly touchSliderRows: number;
    readonly listRowRows: number;
    readonly valueColumns: number;
    readonly resetColumns: number;
    readonly resetGapColumns: number;
    readonly buttonPaddingColumns: number;
    readonly buttonGapColumns: number;
    readonly frameColumns: number;
    readonly frameRows: number;
}

export const DRAWN_METRICS: ReaderMetrics = {
    menuColumns: 23,
    drawerColumns: 30,
    searchColumns: 62,
    mostTextColumns: 56,
    leastTextColumns: 34,
    mostStageColumns: 66,
    leastStageColumns: 41,
    marginColumns: 3,
    narrowMarginColumns: 1.75,
    stageLeftColumns: 1.5,
    topRows: 2,
    barRows: 2.25,
    headingScales: [1.7, 1.3, 1.1, 1],
    codeScale: CODE_ROW_PX / ROW_PX,
    smallScale: SMALL_TEXT_PX / BODY_TEXT_PX,
    hairlineRows: HAIRLINE_PX / ROW_PX,
    edgeColumns: HAIRLINE_PX / (ROW_PX * UNIT_ASPECT),
    edgeRows: HAIRLINE_PX / ROW_PX,
    blockGapRows: 0.7,
    sectionGapRows: 1,
    itemGapRows: 0.25,
    headingGapRows: [0, 1.8, 1.4, 1.1],
    headingLineGapRows: 0.8,
    codePaddingRows: 0.6,
    entryPaddingRows: 0.15,
    touchPaddingRows: 0.5,
    markColumns: 0.4,
    cornerRadius: 0.3,
    stageGapRows: 0.5,
    buttonRows: 1.35,
    touchButtonRows: 1.9,
    controlRows: 1.3,
    touchSliderRows: 1.6,
    listRowRows: 1.15,
    valueColumns: 3.5,
    resetColumns: 3.75,
    resetGapColumns: 0.5,
    buttonPaddingColumns: 1,
    buttonGapColumns: 0.75,
    frameColumns: 0.5,
    frameRows: 0.25,
};

export const CELL_METRICS: ReaderMetrics = {
    menuColumns: 28,
    drawerColumns: 34,
    searchColumns: 76,
    mostTextColumns: 74,
    leastTextColumns: 40,
    mostStageColumns: 80,
    leastStageColumns: 46,
    marginColumns: 2,
    narrowMarginColumns: 2,
    stageLeftColumns: 1,
    topRows: 1,
    barRows: 1,
    headingScales: [1, 1, 1, 1],
    codeScale: 1,
    smallScale: 1,
    hairlineRows: 1,
    edgeColumns: 0,
    edgeRows: 0,
    blockGapRows: 1,
    sectionGapRows: 1,
    itemGapRows: 0,
    headingGapRows: [0, 1, 1, 1],
    headingLineGapRows: 0,
    codePaddingRows: 0,
    entryPaddingRows: 0,
    touchPaddingRows: 0,
    markColumns: 1,
    cornerRadius: 0,
    stageGapRows: 1,
    buttonRows: 1,
    touchButtonRows: 1,
    controlRows: 1,
    touchSliderRows: 1,
    listRowRows: 1,
    valueColumns: 5,
    resetColumns: 7,
    resetGapColumns: 1,
    buttonPaddingColumns: 1,
    buttonGapColumns: 1,
    frameColumns: 1,
    frameRows: 1,
};

const METRICS_BY_LOOK: Readonly<Record<UiLook, ReaderMetrics>> = {terminal: CELL_METRICS, window: DRAWN_METRICS};

export function readerMetricsOf(world: World): ReaderMetrics {
    return METRICS_BY_LOOK[uiLookOf(world)];
}

export function drawsShapes(world: World): boolean {
    return uiLookOf(world) === UI_LOOKS.window;
}

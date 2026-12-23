import {HALF} from "@jsengine/engine/math";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {UNIT_ASPECT} from "../look/readerMetrics";
import type {ReaderMetrics} from "../look/readerMetrics";
import type {TextWidth} from "../look/textWidth";
import type {ViewSize} from "./exampleRun";
import type {ShellLayout} from "../shell/shellLayout";
import {KEYS_MESSAGE} from "./stageTexts";

export interface StageRoom {
    readonly columns: number;
    readonly pageRows: number;
    readonly isBesideText: boolean;
    readonly isTouched: boolean;
    readonly drawsShapes: boolean;
}

export interface StageNeeds {
    readonly picture: SpriteImage | undefined;
    readonly controlLabels: readonly string[];
}

export interface StageMeasures {
    readonly room: StageRoom;
    readonly view: ViewSize;
    readonly gapRows: number;
    readonly messageRows: number;
    readonly buttonRows: number;
    readonly control: ControlMeasures;
    readonly rows: number;
}

export interface ControlMeasures {
    readonly rows: number;
    readonly isOnOneLine: boolean;
    readonly labelColumns: number;
    readonly sliderColumns: number;
    readonly sliderRows: number;
}

const DEFAULT_PICTURE_RATIO = 0.6;
const MOST_PAGE_PART_IN_TEXT = 0.6;
const LEAST_SLIDER_COLUMNS = 6;
const LABEL_GAP_COLUMNS = 1;
const SCROLLBAR_COLUMNS = 1;
const SCROLLBAR_GAP_COLUMNS = 0.5;
const ROW_PARTS = 4;
const LINE_FILL = 0.92;

export function stageRoomOf({kind, stage, page, text}: ShellLayout, metrics: ReaderMetrics, drawsShapes: boolean): StageRoom {
    const columns = stage === undefined ? text.columns : stage.width - metrics.marginColumns - metrics.stageLeftColumns;
    return {columns, pageRows: page.height, isBesideText: stage !== undefined, isTouched: kind === "phone" && drawsShapes, drawsShapes};
}

function viewSizeOf({columns, pageRows, isBesideText, drawsShapes}: StageRoom, picture: SpriteImage | undefined): ViewSize {
    const rowsPerColumn = (picture === undefined ? DEFAULT_PICTURE_RATIO : picture.sizeY / picture.sizeX) * UNIT_ASPECT;
    const most = pageRows * (isBesideText ? HALF : MOST_PAGE_PART_IN_TEXT), rows = Math.min(columns * rowsPerColumn, most);
    const wantedColumns = Math.min(columns, rows / rowsPerColumn);
    return drawsShapes ? {columns: wantedColumns, rows} : {columns: Math.floor(wantedColumns), rows: Math.max(1, Math.floor(rows))};
}

export function detailColumnsOf({columns, isBesideText, drawsShapes}: StageRoom): number {
    return isBesideText ? columns - SCROLLBAR_COLUMNS - (drawsShapes ? SCROLLBAR_GAP_COLUMNS : 0) : columns;
}

function controlMeasuresOf(room: StageRoom, metrics: ReaderMetrics, widthOf: TextWidth, labels: readonly string[]): ControlMeasures {
    const {isTouched} = room, valueColumns = metrics.valueColumns + metrics.resetGapColumns + metrics.resetColumns, columns = detailColumnsOf(room);
    const labelColumns = Math.ceil(Math.max(0, ...labels.map(widthOf)) * metrics.smallScale) + LABEL_GAP_COLUMNS;
    const besideLabel = columns - labelColumns - valueColumns;
    const isOnOneLine = !isTouched && besideLabel >= LEAST_SLIDER_COLUMNS;
    if (isOnOneLine) return {rows: metrics.controlRows, isOnOneLine, labelColumns, sliderColumns: besideLabel, sliderRows: metrics.controlRows};
    const sliderRows = isTouched ? metrics.touchSliderRows : metrics.controlRows;
    return {rows: metrics.smallScale + sliderRows, isOnOneLine, labelColumns: columns, sliderColumns: Math.floor(columns - valueColumns), sliderRows};
}

export function stageMeasuresOf(room: StageRoom, metrics: ReaderMetrics, widthOf: TextWidth, {picture, controlLabels}: StageNeeds): StageMeasures {
    const {columns, isTouched} = room, gapRows = metrics.stageGapRows;
    const view = viewSizeOf(room, picture), control = controlMeasuresOf(room, metrics, widthOf, controlLabels);
    const buttonRows = isTouched ? metrics.touchButtonRows : metrics.buttonRows;
    const messageRows = isTouched ? buttonRows : Math.ceil(Math.ceil(widthOf(KEYS_MESSAGE) * metrics.smallScale / (columns * LINE_FILL)) * metrics.smallScale * ROW_PARTS) / ROW_PARTS;
    const parts = [view.rows, buttonRows, messageRows, control.rows * controlLabels.length, buttonRows];
    return {room, view, gapRows, messageRows, buttonRows, control, rows: parts.reduce((total, part) => total + part, 0) + gapRows * (parts.length - 1)};
}

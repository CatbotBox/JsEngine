import {Resource} from "../../core";
import {DEFAULT_UI_SCALE} from "./uiDisplaySettings";

export const DEFAULT_REFERENCE_COLUMNS = 80;
export const DEFAULT_REFERENCE_ROWS = 24;
export const DEFAULT_UI_SCALE_STEP = 0.25;

const UNFITTED_SCALE = 1;

export interface UiScreenFitSizes {
    readonly referenceColumns: number;
    readonly referenceRows: number;
    readonly scaleStep: number;
    readonly minLayoutColumns: number;
    readonly minLayoutRows: number;
}

function flooredToStep(scale: number, step: number): number {
    return Math.floor(scale / step) * step;
}

export function screenFitFactor(sizes: UiScreenFitSizes, screenColumns: number, screenRows: number): number {
    const fitted = flooredToStep(Math.min(screenColumns / sizes.referenceColumns, screenRows / sizes.referenceRows), sizes.scaleStep);
    return Math.max(UNFITTED_SCALE, fitted);
}

export function largestScaleFittingMinLayout(sizes: UiScreenFitSizes, screenColumns: number, screenRows: number): number {
    return flooredToStep(Math.min(screenColumns / sizes.minLayoutColumns, screenRows / sizes.minLayoutRows), sizes.scaleStep);
}

export function fittedUiScale(sizes: UiScreenFitSizes, requestedScale: number, screenColumns: number, screenRows: number): number {
    const wanted = screenFitFactor(sizes, screenColumns, screenRows) * requestedScale;
    return Math.max(sizes.scaleStep, Math.min(wanted, largestScaleFittingMinLayout(sizes, screenColumns, screenRows)));
}

export class UiScreenFit extends Resource implements UiScreenFitSizes {
    public referenceColumns = DEFAULT_REFERENCE_COLUMNS;
    public referenceRows = DEFAULT_REFERENCE_ROWS;
    public scaleStep = DEFAULT_UI_SCALE_STEP;
    public minLayoutColumns = DEFAULT_REFERENCE_COLUMNS;
    public minLayoutRows = DEFAULT_REFERENCE_ROWS;
    private _fittedScale = DEFAULT_UI_SCALE;

    public get fittedScale(): number {
        return this._fittedScale;
    }

    public fitDisplayScale(requestedScale: number, screenColumns: number, screenRows: number): number {
        this._fittedScale = fittedUiScale(this, requestedScale, screenColumns, screenRows);
        return this._fittedScale;
    }
}

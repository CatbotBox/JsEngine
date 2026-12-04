import {TextColor} from "../../rendering/textColor";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import {fractionOfRange, numberAtFraction} from "../fields/uiNumberValue";
import type {UiNumberValue} from "../fields/uiNumberValue";
import type {UiSlider} from "./uiSlider";
import type {UiSliderTheme} from "./uiSliderTheme";

export interface UiSliderGlyphs {
    readonly start: string;
    readonly filled: string;
    readonly thumb: string;
    readonly empty: string;
    readonly end: string;
}

export const UI_SLIDER_GLYPHS: UiSliderGlyphs = {start: "[", filled: "█", thumb: "█", empty: "░", end: "]"};

export const SLIDER_LABEL_GAP_COLUMNS = 1;
const NO_LABEL_GAP_COLUMNS = 0;
const MIN_TRACK_COLUMNS = 1;
const LEFTMOST_FRACTION = 0;

function resolvedColor(override: TextColor, themed: TextColor, labelForeground: TextColor): TextColor {
    if (!TextColor.isDefault(override)) return override;
    return TextColor.isDefault(themed) ? labelForeground : themed;
}

export function sliderTrackColumns(theme: Readonly<UiSliderTheme>): number {
    return Math.max(MIN_TRACK_COLUMNS, Math.floor(theme.trackColumns));
}

export function sliderStartColumns(): number {
    return lineWidthUnits(UI_SLIDER_GLYPHS.start, COLUMN_METRICS);
}

export function sliderWidthColumns(trackColumns: number): number {
    return sliderStartColumns() + trackColumns + lineWidthUnits(UI_SLIDER_GLYPHS.end, COLUMN_METRICS);
}

export function sliderLeadingColumns(trackColumns: number, label: string): number {
    const gap = label.length === 0 ? NO_LABEL_GAP_COLUMNS : SLIDER_LABEL_GAP_COLUMNS;
    return sliderWidthColumns(trackColumns) + gap;
}

export function sliderThumbColumn(slider: Readonly<UiNumberValue>, trackColumns: number): number {
    return Math.round(fractionOfRange(slider.value, slider) * (trackColumns - 1));
}

export function sliderValueAtColumn(slider: Readonly<UiNumberValue>, column: number, trackColumns: number): number {
    const lastColumn = trackColumns - 1;
    return numberAtFraction(lastColumn > 0 ? column / lastColumn : LEFTMOST_FRACTION, slider);
}

export function sliderFillColor(slider: Readonly<UiSlider>, theme: Readonly<UiSliderTheme>, labelForeground: TextColor): TextColor {
    return resolvedColor(slider.fillColor, theme.fillColor, labelForeground);
}

export function sliderTrackColor(slider: Readonly<UiSlider>, theme: Readonly<UiSliderTheme>, labelForeground: TextColor): TextColor {
    return resolvedColor(slider.trackColor, theme.trackColor, labelForeground);
}

export function sliderThumbColor(slider: Readonly<UiSlider>, theme: Readonly<UiSliderTheme>, labelForeground: TextColor): TextColor {
    return resolvedColor(slider.thumbColor, theme.thumbColor, labelForeground);
}

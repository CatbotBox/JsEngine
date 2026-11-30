import {TextColor} from "../rendering/textColor";

export const DEFAULT_SLIDER_TRACK_COLUMNS = 10;

export class UiSliderStyle {
    public trackColumns = DEFAULT_SLIDER_TRACK_COLUMNS;
    public fillColor: TextColor = TextColor.DEFAULT;
    public trackColor: TextColor = TextColor.BRIGHT_BLACK;
    public thumbColor: TextColor = TextColor.BRIGHT_WHITE;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
}

export function sameSliderStyle(a: Readonly<UiSliderStyle>, b: Readonly<UiSliderStyle>): boolean {
    return a.trackColumns === b.trackColumns && a.fillColor === b.fillColor && a.trackColor === b.trackColor && a.thumbColor === b.thumbColor
        && a.disabledColor === b.disabledColor;
}

export function copySliderStyle(target: UiSliderStyle, source: Readonly<UiSliderStyle>): void {
    target.trackColumns = source.trackColumns;
    target.fillColor = source.fillColor;
    target.trackColor = source.trackColor;
    target.thumbColor = source.thumbColor;
    target.disabledColor = source.disabledColor;
}

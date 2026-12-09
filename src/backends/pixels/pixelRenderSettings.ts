import {Resource} from "../../engine/core";
import {BLACK_RGB} from "../../engine/rendering/packedRgb";
import {hasNoPixels} from "./pixelPresenter";
import type {PixelPresenterSize} from "./pixelPresenter";

const DEFAULT_PIXELS_PER_SCREEN_UNIT_X = 8;
const MIN_PIXELS_PER_SCREEN_UNIT_X = 1;
const NO_FIT_UNITS = 0;

export class PixelRenderSettings extends Resource {
    public static readonly DEFAULT_BACKGROUND_COLOR = BLACK_RGB;
    public static readonly DEFAULT_PIXELS_PER_SCREEN_UNIT_X = DEFAULT_PIXELS_PER_SCREEN_UNIT_X;

    public backgroundColor: number = BLACK_RGB;
    public pixelsPerScreenUnitX: number = DEFAULT_PIXELS_PER_SCREEN_UNIT_X;
    public fitWidthUnits: number = NO_FIT_UNITS;
    public fitHeightUnits: number = NO_FIT_UNITS;

    public fitsView(): boolean {
        return this.fitWidthUnits > NO_FIT_UNITS && this.fitHeightUnits > NO_FIT_UNITS;
    }

    public wholePixelsPerScreenUnitX(presentedOrUndefined?: PixelPresenterSize): number {
        const fitted = this.fitsView() && presentedOrUndefined !== undefined && !hasNoPixels(presentedOrUndefined);
        const requested = fitted ? Math.min(presentedOrUndefined.widthPx / this.fitWidthUnits, presentedOrUndefined.heightPx / this.fitHeightUnits) : this.pixelsPerScreenUnitX;
        return Number.isFinite(requested) && requested >= MIN_PIXELS_PER_SCREEN_UNIT_X ? Math.floor(requested) : MIN_PIXELS_PER_SCREEN_UNIT_X;
    }
}

export function pixelsPerScreenUnitXOf(settings: PixelRenderSettings | undefined, presentedOrUndefined?: PixelPresenterSize): number {
    return settings === undefined ? DEFAULT_PIXELS_PER_SCREEN_UNIT_X : settings.wholePixelsPerScreenUnitX(presentedOrUndefined);
}

export function backgroundColorOf(settings: PixelRenderSettings | undefined): number {
    return settings === undefined ? PixelRenderSettings.DEFAULT_BACKGROUND_COLOR : settings.backgroundColor;
}

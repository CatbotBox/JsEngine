import {Resource} from "../../engine/core";
import {Color} from "../../engine/rendering/color";
import {hasNoPixels} from "./pixelPresenter";
import type {PixelPresenterSize} from "./pixelPresenter";

const DEFAULT_PIXELS_PER_SCREEN_UNIT_X = 8;
const MIN_PIXELS_PER_SCREEN_UNIT_X = 1;
const NO_FIT_UNITS = 0;

export class PixelRenderSettings extends Resource {
    public static readonly DEFAULT_BACKGROUND_COLOR = Color.BLACK;
    public static readonly DEFAULT_PIXELS_PER_SCREEN_UNIT_X = DEFAULT_PIXELS_PER_SCREEN_UNIT_X;

    public backgroundColor: Color = Color.BLACK;
    public pixelsPerScreenUnitX: number = DEFAULT_PIXELS_PER_SCREEN_UNIT_X;
    public fitWidthUnits: number = NO_FIT_UNITS;
    public fitHeightUnits: number = NO_FIT_UNITS;
    public fitAreaSquareUnits: number = NO_FIT_UNITS;

    public fitsView(): boolean {
        return this.fitWidthUnits > NO_FIT_UNITS && this.fitHeightUnits > NO_FIT_UNITS;
    }

    public wholePixelsPerScreenUnitX(presentedOrUndefined?: PixelPresenterSize): number {
        const requested = presentedOrUndefined === undefined || hasNoPixels(presentedOrUndefined) ? this.pixelsPerScreenUnitX : this.fittedPixelsPerScreenUnitX(presentedOrUndefined);
        return Number.isFinite(requested) && requested >= MIN_PIXELS_PER_SCREEN_UNIT_X ? Math.floor(requested) : MIN_PIXELS_PER_SCREEN_UNIT_X;
    }

    private fittedPixelsPerScreenUnitX({widthPx, heightPx}: PixelPresenterSize): number {
        if (this.fitAreaSquareUnits > NO_FIT_UNITS) return Math.sqrt(widthPx * heightPx / this.fitAreaSquareUnits);
        return this.fitsView() ? Math.min(widthPx / this.fitWidthUnits, heightPx / this.fitHeightUnits) : this.pixelsPerScreenUnitX;
    }
}

export function pixelsPerScreenUnitXOf(settings: PixelRenderSettings | undefined, presentedOrUndefined?: PixelPresenterSize): number {
    return settings === undefined ? DEFAULT_PIXELS_PER_SCREEN_UNIT_X : settings.wholePixelsPerScreenUnitX(presentedOrUndefined);
}

export function backgroundColorOf(settings: PixelRenderSettings | undefined): Color {
    return settings === undefined ? PixelRenderSettings.DEFAULT_BACKGROUND_COLOR : settings.backgroundColor;
}

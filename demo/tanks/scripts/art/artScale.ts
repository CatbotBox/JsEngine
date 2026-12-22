import {Resource} from "@jsengine/engine/core";

const COARSE = 0;
const SPRITE_PIXELS_PER_UNIT = 5;
const UI_PIXELS_PER_UNIT = 8;
const MIN_DEVICE_PIXELS = 1;
const SETTLE_MS = 250;
const NO_TIME = 0;

function pixelsPerUnitNear(devicePixelsPerUnit: number, wanted: number): number {
    return devicePixelsPerUnit / Math.max(MIN_DEVICE_PIXELS, Math.round(devicePixelsPerUnit / wanted));
}

export class ArtScale extends Resource {
    private _pixelsPerUnit = COARSE;
    private _uiPixelsPerUnit = COARSE;
    private _offered = COARSE;
    private _offeredForMs = NO_TIME;

    public get isFine(): boolean {
        return this._pixelsPerUnit !== COARSE;
    }

    public get pixelsPerUnit(): number {
        return this._pixelsPerUnit;
    }

    public get uiPixelsPerUnit(): number {
        return this._uiPixelsPerUnit;
    }

    public fit(devicePixelsPerUnit: number, elapsedMs: number): void {
        const fitted = pixelsPerUnitNear(devicePixelsPerUnit, SPRITE_PIXELS_PER_UNIT);
        this._offeredForMs = fitted === this._offered ? this._offeredForMs + elapsedMs : NO_TIME;
        this._offered = fitted;
        if (this.isFine && this._offeredForMs < SETTLE_MS) return;
        this._pixelsPerUnit = fitted;
        this._uiPixelsPerUnit = pixelsPerUnitNear(devicePixelsPerUnit, UI_PIXELS_PER_UNIT);
    }
}

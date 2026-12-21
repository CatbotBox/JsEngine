import {Resource} from "../../../engine/core";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import type {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import type {UiGpuBatchTexture} from "./uiGpuBatches";

const FIRST_VERSION = 0;

export interface UiGpuViewSink {
    placeViewTexture(texture: UiGpuBatchTexture, textureWidthPx: number, textureHeightPx: number, extent: SnappedUiRect, visible: SnappedUiRect): void;
}

export interface UiGpuPainterEncoder {
    place(painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, sink: UiGpuViewSink): boolean;
}

export interface UiGpuPainterEncoderList {
    readonly encoders: readonly UiGpuPainterEncoder[];
}

export class UiGpuPainterEncoders extends Resource implements UiGpuPainterEncoderList {
    private _encoders: readonly UiGpuPainterEncoder[] = [];
    private _version = FIRST_VERSION;

    public get encoders(): readonly UiGpuPainterEncoder[] {
        return this._encoders;
    }

    public get version(): number {
        return this._version;
    }

    public add(encoder: UiGpuPainterEncoder): void {
        this._encoders = [...this._encoders, encoder];
        this._version++;
    }

    public remove(encoder: UiGpuPainterEncoder): void {
        if (!this._encoders.includes(encoder)) return;
        this._encoders = this._encoders.filter(existing => existing !== encoder);
        this._version++;
    }
}

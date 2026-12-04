export interface GlyphCanvasMetrics {
    readonly width: number;
    readonly fontBoundingBoxAscent?: number;
    readonly fontBoundingBoxDescent?: number;
    readonly actualBoundingBoxLeft?: number;
    readonly actualBoundingBoxRight?: number;
    readonly actualBoundingBoxAscent?: number;
    readonly actualBoundingBoxDescent?: number;
}

export interface GlyphCanvasImage {
    readonly data: ArrayLike<number>;
}

export interface GlyphCanvasContext {
    font: string;
    fillStyle: unknown;
    textAlign: string;
    textBaseline: string;
    measureText(text: string): GlyphCanvasMetrics;
    clearRect(x: number, y: number, width: number, height: number): void;
    fillText(text: string, x: number, y: number): void;
    getImageData(x: number, y: number, width: number, height: number): GlyphCanvasImage;
}

export type GlyphCanvasFactory = (widthPx: number, heightPx: number) => GlyphCanvasContext;

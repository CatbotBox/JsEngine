export const RGBA_BYTES_PER_PIXEL = 4;

export interface PixelFrameDrawnTiles {
    readonly tileSizePx: number;
    readonly columns: number;
    readonly rows: number;
    readonly drawn: Uint8Array;
    readonly backgroundPixel: number;
}

export interface PixelFrameArea {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export interface PixelFrame {
    readonly widthPx: number;
    readonly heightPx: number;
    // Reused for the next frame: a presenter that keeps it past present() copies it.
    readonly rgba: Uint8ClampedArray;
    readonly pixelsPerScreenUnitX: number;
    readonly pixelsPerScreenUnitY: number;
    readonly drawnTiles?: PixelFrameDrawnTiles;
    readonly changedArea?: PixelFrameArea;
}

export function pixelFrameBuffers(frame: PixelFrame): ArrayBuffer[] {
    return [frame.rgba.buffer as ArrayBuffer];
}

export function copyPixelFrame(frame: PixelFrame): PixelFrame {
    return {
        widthPx: frame.widthPx,
        heightPx: frame.heightPx,
        rgba: frame.rgba.slice(),
        pixelsPerScreenUnitX: frame.pixelsPerScreenUnitX,
        pixelsPerScreenUnitY: frame.pixelsPerScreenUnitY,
        ...changedAreaFieldsOf(frame),
    };
}

export function changedAreaFieldsOf(frame: PixelFrame): {readonly changedArea?: PixelFrameArea} {
    const area = frame.changedArea;
    return area === undefined ? {} : {changedArea: {left: area.left, top: area.top, right: area.right, bottom: area.bottom}};
}

export function wholePixelFrameOf(frame: PixelFrame): PixelFrame {
    if (frame.changedArea === undefined) return frame;
    const {widthPx, heightPx, rgba, pixelsPerScreenUnitX, pixelsPerScreenUnitY, drawnTiles} = frame;
    return drawnTiles === undefined ? {widthPx, heightPx, rgba, pixelsPerScreenUnitX, pixelsPerScreenUnitY} : {widthPx, heightPx, rgba, pixelsPerScreenUnitX, pixelsPerScreenUnitY, drawnTiles};
}

function isPixelCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPixelScale(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isPixelFrame(value: unknown): value is PixelFrame {
    if (typeof value !== "object" || value === null) return false;
    const frame = value as Partial<Record<keyof PixelFrame, unknown>>;
    if (!isPixelCount(frame.widthPx) || !isPixelCount(frame.heightPx)) return false;
    if (!isPixelScale(frame.pixelsPerScreenUnitX) || !isPixelScale(frame.pixelsPerScreenUnitY)) return false;
    return frame.rgba instanceof Uint8ClampedArray && frame.rgba.length === frame.widthPx * frame.heightPx * RGBA_BYTES_PER_PIXEL;
}

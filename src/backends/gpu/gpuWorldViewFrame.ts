export interface GpuWorldViewFrame {
    readonly bitmap: ImageBitmap | OffscreenCanvas;
    readonly widthPx: number;
    readonly heightPx: number;
}

interface BitmapFields {
    readonly width?: unknown;
    readonly height?: unknown;
}

function isPositiveWholeNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export function isGpuWorldViewFrame(value: unknown): value is GpuWorldViewFrame {
    if (typeof value !== "object" || value === null) return false;
    const frame = value as Partial<Record<keyof GpuWorldViewFrame, unknown>>;
    const bitmap = frame.bitmap;
    if (typeof bitmap !== "object" || bitmap === null) return false;
    const size = bitmap as BitmapFields;
    return isPositiveWholeNumber(size.width) && isPositiveWholeNumber(size.height) && isPositiveWholeNumber(frame.widthPx) && isPositiveWholeNumber(frame.heightPx);
}

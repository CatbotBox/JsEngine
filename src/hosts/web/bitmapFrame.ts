export interface BitmapFrame {
    readonly bitmap: ImageBitmap;
    readonly pixelsPerScreenUnitX: number;
    readonly pixelsPerScreenUnitY: number;
}

export function bitmapFrameTransfers(frame: BitmapFrame): ImageBitmap[] {
    return [frame.bitmap];
}

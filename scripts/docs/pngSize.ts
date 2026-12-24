const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WIDTH_OFFSET_BYTES = 16;
const HEIGHT_OFFSET_BYTES = 20;
const SIZED_HEADER_BYTES = 24;

export interface PictureSize {
    readonly widthPx: number;
    readonly heightPx: number;
}

export function pngSize(file: Buffer): PictureSize | undefined {
    const isPng = file.length >= SIZED_HEADER_BYTES && file.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
    return isPng ? {widthPx: file.readUInt32BE(WIDTH_OFFSET_BYTES), heightPx: file.readUInt32BE(HEIGHT_OFFSET_BYTES)} : undefined;
}

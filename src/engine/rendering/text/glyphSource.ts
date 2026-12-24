export const FULL_COVERAGE = 255;

const SIZE_KEY_HEIGHT_LIMIT = 0x10000;

export interface GlyphSource {
    coverage(codePoint: number, widthPx: number, heightPx: number): Uint8Array;

    withFamily?(family: string): GlyphSource;
}

export function glyphSizeKey(widthPx: number, heightPx: number): number {
    return widthPx * SIZE_KEY_HEIGHT_LIMIT + heightPx;
}

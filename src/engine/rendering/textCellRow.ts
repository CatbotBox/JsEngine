import type {TextColor} from "./textColor";

export const TRANSPARENT_GLYPH = -1;

export interface TextCellRow {
    readonly width: number;
    readonly glyphs: ArrayLike<number>;
    readonly foregrounds: ArrayLike<TextColor>;
    readonly backgrounds: ArrayLike<TextColor>;
}

export interface BlittableText {
    readonly sizeY: number;
    rowAt(y: number): TextCellRow;
}

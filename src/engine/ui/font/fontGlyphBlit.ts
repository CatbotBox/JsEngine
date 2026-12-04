import type {FontFaceGlyph} from "../../rendering/text/fontFaceGlyphs";
import {FULL_COVERAGE} from "../../rendering/text/glyphSource";
import type {SnappedUiRect} from "../node/uiSnapping";
import type {UiPixelPaintTarget} from "../node/uiPixelPaintTarget";

const NO_COVERAGE = 0;

export function blitFontGlyph(target: UiPixelPaintTarget, glyph: FontFaceGlyph, penPx: number, baselinePx: number, clip: Readonly<SnappedUiRect>, rgb: number, depth: number): void {
    const x = penPx + glyph.leftPx, y = baselinePx + glyph.topPx;
    const left = Math.max(x, clip.left), right = Math.min(x + glyph.widthPx, clip.right);
    const top = Math.max(y, clip.top), bottom = Math.min(y + glyph.heightPx, clip.bottom);
    if (left >= right || top >= bottom) return;
    target.markDrawn(left, top, right, bottom);
    const mask = glyph.mask, targetWidthPx = target.widthPx;
    for (let row = top; row < bottom; row++) {
        const rowIndex = row * targetWidthPx, maskRow = (row - y) * glyph.widthPx - x;
        for (let column = left; column < right; column++) {
            const covered = mask[maskRow + column];
            if (covered !== NO_COVERAGE) target.blendRgb(rowIndex + column, depth, rgb, covered / FULL_COVERAGE);
        }
    }
}

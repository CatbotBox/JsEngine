import {Color} from "../../engine/rendering/color";
import {FULL_COVERAGE} from "../../engine/rendering/text/glyphSource";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {UiGlyphSink} from "../../engine/ui/text/textPainter";
import type {PixelFramebuffer} from "./pixelFramebuffer";

const NO_COVERAGE = 0;
const NO_RGB = Color.BLACK;

export class UiPixelGlyphBlender implements UiGlyphSink {
    private readonly _area = new SnappedUiRect();
    private _framebuffer: PixelFramebuffer | undefined;
    private _rgb = NO_RGB;

    public constructor(private readonly _clip: SnappedUiRect, private readonly _depth: number) {
    }

    public begin(framebuffer: PixelFramebuffer): void {
        this._framebuffer = framebuffer;
    }

    public beginGlyphRun(_glyphSet: object, _sizeKey: number, rgb: Color): void {
        this._rgb = rgb;
    }

    public placeGlyph(_codePoint: number, mask: Uint8Array, maskWidthPx: number, maskHeightPx: number, leftPx: number, topPx: number): void {
        const framebuffer = this._framebuffer;
        if (framebuffer === undefined) return;
        const area = this._area.set(leftPx, topPx, leftPx + maskWidthPx, topPx + maskHeightPx).intersect(this._clip);
        framebuffer.markDrawn(area.left, area.top, area.right, area.bottom);
        const widthPx = framebuffer.widthPx, rgb = this._rgb, depth = this._depth;
        for (let y = area.top; y < area.bottom; y++) {
            const rowIndex = y * widthPx, maskRow = (y - topPx) * maskWidthPx - leftPx;
            for (let x = area.left; x < area.right; x++) {
                const covered = mask[maskRow + x];
                if (covered !== NO_COVERAGE) framebuffer.blendRgb(rowIndex + x, depth, rgb, covered / FULL_COVERAGE);
            }
        }
    }
}

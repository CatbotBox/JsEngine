const RGBA_BYTES = 4;
const GLYPH_WIDTH_PX = 9, ASCENT_PX = 14, DESCENT_PX = 4;

function ignore(): void {
}

class PaintedContext {
    public font = "";
    public fillStyle: unknown = "";
    public textBaseline = "";
    public readonly clearRect = ignore;
    public readonly drawImage = ignore;
    public readonly save = ignore;
    public readonly restore = ignore;
    public readonly beginPath = ignore;
    public readonly rect = ignore;
    public readonly clip = ignore;
    public readonly fillText = ignore;
    private _fills = 0;

    public fillRect(): void {
        this._fills++;
    }

    public measureText(): {readonly width: number, readonly fontBoundingBoxAscent: number, readonly fontBoundingBoxDescent: number} {
        return {width: GLYPH_WIDTH_PX, fontBoundingBoxAscent: ASCENT_PX, fontBoundingBoxDescent: DESCENT_PX};
    }

    public getImageData(_x: number, _y: number, width: number, height: number): {readonly data: Uint8ClampedArray} {
        return {data: new Uint8ClampedArray(width * height * RGBA_BYTES).fill(this._fills)};
    }
}

class PaintedCanvas {
    public width = 1;
    public height = 1;
    private readonly _context = new PaintedContext();

    public getContext(): PaintedContext {
        return this._context;
    }
}

export function createPaintedCanvas(): OffscreenCanvas {
    return new PaintedCanvas() as unknown as OffscreenCanvas;
}

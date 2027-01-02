import type {SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;
const BYTE = 0xff;
const GREEN_SHIFT = 8;
const BLUE_SHIFT = 16;
const ALPHA_SHIFT = 24;
const OPAQUE = 255;

export class PixelPicture {
    public readonly pixels: Uint32Array;

    public constructor(public readonly widthPx: number, public readonly heightPx: number, rgba: Uint8Array) {
        this.pixels = new Uint32Array(rgba.slice().buffer);
    }

    public static of(image: SpriteImage): PixelPicture {
        return new PixelPicture(image.sizeX, image.sizeY, image.rgba);
    }

    public static blank(widthPx: number, heightPx: number): PixelPicture {
        return new PixelPicture(widthPx, heightPx, new Uint8Array(widthPx * heightPx * RGBA_BYTES));
    }

    public get rgba(): Uint8Array {
        return new Uint8Array(this.pixels.buffer);
    }

    public repeatedAt(x: number, y: number): number {
        const {widthPx, heightPx} = this;
        return this.pixels[(y % heightPx + heightPx) % heightPx * widthPx + (x % widthPx + widthPx) % widthPx];
    }

    public stamp({widthPx, heightPx, pixels}: PixelPicture, left: number, top: number): void {
        const firstX = Math.max(0, -left), lastX = Math.min(widthPx, this.widthPx - left), firstY = Math.max(0, -top), lastY = Math.min(heightPx, this.heightPx - top);
        for (let y = firstY; y < lastY; y++) for (let x = firstX; x < lastX; x++) {
            const from = pixels[y * widthPx + x], alpha = from >>> ALPHA_SHIFT;
            if (alpha === 0) continue;
            const at = (top + y) * this.widthPx + left + x;
            this.pixels[at] = alpha === OPAQUE ? from : mixed(this.pixels[at], from, alpha / OPAQUE);
        }
    }
}

export function brightened(pixel: number, factor: number): number {
    const red = Math.min(OPAQUE, (pixel & BYTE) * factor), green = Math.min(OPAQUE, (pixel >> GREEN_SHIFT & BYTE) * factor), blue = Math.min(OPAQUE, (pixel >> BLUE_SHIFT & BYTE) * factor);
    return (OPAQUE << ALPHA_SHIFT | blue << BLUE_SHIFT | green << GREEN_SHIFT | red) >>> 0;
}

export function mixed(under: number, over: number, share: number): number {
    const channel = (shift: number): number => Math.round((under >> shift & BYTE) * (1 - share) + (over >> shift & BYTE) * share);
    return (OPAQUE << ALPHA_SHIFT | channel(BLUE_SHIFT) << BLUE_SHIFT | channel(GREEN_SHIFT) << GREEN_SHIFT | channel(0)) >>> 0;
}

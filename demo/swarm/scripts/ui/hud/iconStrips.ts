import {SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;
const NO_ICONS = 0;

function drawIcon(strip: Uint8Array, stripWidth: number, icon: SpriteImage, left: number): void {
    const rowBytes = icon.sizeX * RGBA_BYTES;
    for (let y = 0; y < icon.sizeY; y++) strip.set(icon.rgba.subarray(y * rowBytes, (y + 1) * rowBytes), (y * stripWidth + left) * RGBA_BYTES);
}

export class IconStrips {
    private readonly _strips = new Map<SpriteImage, SpriteImage[]>();

    public stripOf(icon: SpriteImage, count: number, gapPx: number): SpriteImage | undefined {
        if (count <= NO_ICONS) return undefined;
        const strips = this._strips.get(icon) ?? [];
        this._strips.set(icon, strips);
        return strips[count] ??= this.createdStrip(icon, count, gapPx);
    }

    private createdStrip(icon: SpriteImage, count: number, gapPx: number): SpriteImage {
        const pitch = icon.sizeX + gapPx, width = count * pitch - gapPx, rgba = new Uint8Array(width * icon.sizeY * RGBA_BYTES);
        for (let index = 0; index < count; index++) drawIcon(rgba, width, icon, index * pitch);
        return SpriteImage.fromPixels(width, icon.sizeY, rgba, icon.pixelsPerUnit);
    }
}

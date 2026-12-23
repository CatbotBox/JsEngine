import {PNG_SIGNATURE, pngChunk} from "../../../src/engine/assets/image/png";
import {nodeDeflate} from "../../../src/hosts/terminal";
import {RGBA_BYTES} from "./canvas";
import type {Picture} from "./canvas";

const HEADER_BYTES = 13;
const HEIGHT_OFFSET = 4;
const BIT_DEPTH_OFFSET = 8;
const COLOUR_TYPE_OFFSET = 9;
const BITS_PER_PIXEL = 8;
const COLOUR_TYPE_PALETTE = 3;
const RGB_BYTES = 3;
const MOST_COLOURS = 256;

function headerOf({widthPx, heightPx}: Picture): Uint8Array {
    const header = new Uint8Array(HEADER_BYTES), view = new DataView(header.buffer);
    view.setUint32(0, widthPx);
    view.setUint32(HEIGHT_OFFSET, heightPx);
    header[BIT_DEPTH_OFFSET] = BITS_PER_PIXEL;
    header[COLOUR_TYPE_OFFSET] = COLOUR_TYPE_PALETTE;
    return header;
}

export function encodePalettePng(picture: Picture): Uint8Array {
    const {widthPx, heightPx, rgba} = picture, rowBytes = widthPx + 1, scanlines = new Uint8Array(rowBytes * heightPx), indexOfColour = new Map<string, number>(), colours: Uint8Array[] = [];
    for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
        const from = (y * widthPx + x) * RGBA_BYTES, colour = rgba.subarray(from, from + RGBA_BYTES), key = colour.join();
        if (!indexOfColour.has(key)) indexOfColour.set(key, colours.push(colour) - 1);
        scanlines[y * rowBytes + 1 + x] = indexOfColour.get(key)!;
    }
    if (colours.length > MOST_COLOURS) throw new Error(`A palette picture holds ${MOST_COLOURS} colours, not ${colours.length}`);
    return Buffer.concat([
        new Uint8Array(PNG_SIGNATURE),
        pngChunk("IHDR", headerOf(picture)),
        pngChunk("PLTE", Uint8Array.from(colours.flatMap(colour => [...colour.subarray(0, RGB_BYTES)]))),
        pngChunk("tRNS", Uint8Array.from(colours.map(colour => colour[RGB_BYTES]))),
        pngChunk("IDAT", nodeDeflate(scanlines)),
        pngChunk("IEND", new Uint8Array(0)),
    ]);
}

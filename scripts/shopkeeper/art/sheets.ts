import {writeFileSync} from "fs";
import {join} from "path";
import {encodePng} from "../../../src/engine/assets/image/png";
import {nodeDeflate} from "../../../src/hosts/terminal";
import {RGBA_BYTES} from "./canvas";
import type {Picture} from "./canvas";
import {encodePalettePng} from "./palettePng";

export const PIXELS_PER_UNIT = 3;
const JSON_INDENT_SPACES = 2;
const SPRITES_PROJECT_FOLDER = "sprites";

export interface SheetClip {
    readonly name: string;
    readonly frameMs: number;
    readonly loop: "Once" | "Loop";
    readonly pictures: readonly Picture[];
}

function writeJson(path: string, value: unknown): void {
    writeFileSync(path, JSON.stringify(value, null, JSON_INDENT_SPACES) + "\n");
}

export function mirrored({widthPx, heightPx, rgba}: Picture): Picture {
    const flipped = new Uint8Array(rgba.length);
    for (let y = 0; y < heightPx; y++) for (let x = 0; x < widthPx; x++) {
        const from = (y * widthPx + x) * RGBA_BYTES;
        flipped.set(rgba.subarray(from, from + RGBA_BYTES), (y * widthPx + widthPx - 1 - x) * RGBA_BYTES);
    }
    return {widthPx, heightPx, rgba: flipped};
}

function writePng(folder: string, name: string, png: Uint8Array, pixelsPerUnit: number): void {
    const file = `${name}.png`;
    writeFileSync(join(folder, file), png);
    writeJson(join(folder, `${file}.sprite.json`), {format: "jsengine-sprite-image", version: 1, pixelsPerUnit});
}

export function writePicture(folder: string, name: string, {widthPx, heightPx, rgba}: Picture, pixelsPerUnit: number = PIXELS_PER_UNIT): void {
    writePng(folder, name, encodePng(widthPx, heightPx, rgba, nodeDeflate), pixelsPerUnit);
}

export function writeSheet(folder: string, name: string, clips: readonly SheetClip[], pixelsPerUnit: number = PIXELS_PER_UNIT): void {
    const {widthPx: frameWidth, heightPx: frameHeight} = clips[0].pictures[0], pictures = [...new Map(clips.flatMap(clip => clip.pictures).map(picture => [picture.rgba.join(), picture])).values()];
    const columns = Math.ceil(Math.sqrt(pictures.length)), rows = Math.ceil(pictures.length / columns), widthPx = columns * frameWidth, rgba = new Uint8Array(widthPx * rows * frameHeight * RGBA_BYTES);
    const frameOf = new Map(pictures.map((picture, index) => [picture.rgba.join(), index]));
    pictures.forEach((picture, index) => {
        const left = index % columns * frameWidth, top = Math.floor(index / columns) * frameHeight;
        for (let y = 0; y < frameHeight; y++) rgba.set(picture.rgba.subarray(y * frameWidth * RGBA_BYTES, (y + 1) * frameWidth * RGBA_BYTES), ((top + y) * widthPx + left) * RGBA_BYTES);
    });
    writePng(folder, name, encodePalettePng({widthPx, heightPx: rows * frameHeight, rgba}), pixelsPerUnit);
    writeJson(join(folder, `${name}.spriteanim.json`), {
        format: "jsengine-sprite-animation",
        version: 1,
        source: {sheet: `${SPRITES_PROJECT_FOLDER}/${name}.png`, frameWidth, frameHeight},
        clips: clips.map(clip => ({name: clip.name, frames: clip.pictures.map(picture => frameOf.get(picture.rgba.join())), frameMs: clip.frameMs, loop: clip.loop})),
    });
}

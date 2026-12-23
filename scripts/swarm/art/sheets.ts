import {writeFileSync} from "fs";
import {join} from "path";
import {encodePng} from "../../../src/engine/assets/image/png";
import {nodeDeflate} from "../../../src/hosts/terminal";
import {PIXELS_PER_UNIT, RGBA_BYTES} from "./painter";
import type {Picture} from "./painter";

const JSON_INDENT_SPACES = 2;
const SPRITES_PROJECT_FOLDER = "sprites";

export interface SheetClip {
    readonly name: string;
    readonly frameMs: number;
    readonly loop: "Once" | "Loop";
}

function writeJson(path: string, value: unknown): void {
    writeFileSync(path, JSON.stringify(value, null, JSON_INDENT_SPACES) + "\n");
}

function joinedRows(rows: readonly (readonly Picture[])[]): Picture {
    const {widthPx: frameWidth, heightPx: frameHeight} = rows[0][0];
    const widthPx = frameWidth * rows[0].length, heightPx = frameHeight * rows.length, rgba = new Uint8Array(widthPx * heightPx * RGBA_BYTES);
    rows.forEach((frames, row) => frames.forEach((frame, column) => {
        for (let y = 0; y < frameHeight; y++) {
            const from = y * frameWidth * RGBA_BYTES, to = ((row * frameHeight + y) * widthPx + column * frameWidth) * RGBA_BYTES;
            rgba.set(frame.rgba.subarray(from, from + frameWidth * RGBA_BYTES), to);
        }
    }));
    return {widthPx, heightPx, rgba};
}

export function writeSheet(folder: string, name: string, rows: readonly (readonly Picture[])[], clips: readonly SheetClip[]): void {
    const sheet = joinedRows(rows), file = `${name}.png`, frames = rows[0].length;
    writeFileSync(join(folder, file), encodePng(sheet.widthPx, sheet.heightPx, sheet.rgba, nodeDeflate));
    writeJson(join(folder, `${file}.sprite.json`), {format: "jsengine-sprite-image", version: 1, pixelsPerUnit: PIXELS_PER_UNIT});
    if (clips.length === 0) return;
    writeJson(join(folder, `${name}.spriteanim.json`), {
        format: "jsengine-sprite-animation",
        version: 1,
        source: {sheet: `${SPRITES_PROJECT_FOLDER}/${file}`, frameWidth: rows[0][0].widthPx, frameHeight: rows[0][0].heightPx},
        clips: clips.map((clip, row) => ({name: clip.name, frames: Array.from({length: frames}, (_, frame) => row * frames + frame), frameMs: clip.frameMs, loop: clip.loop})),
    });
}

import type * as FileSystem from "fs";
import {encodeJpeg} from "../src/engine/rendering/3d";
import {develop} from "./marble/backdrops/film";
import {PICTURE_HEIGHT, PICTURE_WIDTH} from "./marble/backdrops/picture";
import {renderedLight} from "./marble/backdrops/renderPool";
import {WORLD_BUILDERS} from "./marble/backdrops/worlds";

const DEFAULT_DIRECTORY = "demo/marble/models/backdrop";
const PREVIEW_FLAG = "--preview";
const WORLD_FLAG = "--world";
const DIRECTORY_FLAG = "--out";
const FULL_SAMPLES = 32;
const PREVIEW_SAMPLES = 6;
const JPEG_QUALITY = 90;
const MILLISECONDS_PER_SECOND = 1000;

const fs = require("fs") as typeof FileSystem;

function valueAfter(flag: string): string | null {
    const index = process.argv.indexOf(flag);
    return index < 0 ? null : process.argv[index + 1] ?? null;
}

async function writeBackdrops(): Promise<void> {
    const directory = valueAfter(DIRECTORY_FLAG) ?? DEFAULT_DIRECTORY;
    const chosenWorld = valueAfter(WORLD_FLAG);
    const samples = process.argv.includes(PREVIEW_FLAG) ? PREVIEW_SAMPLES : FULL_SAMPLES;
    const worldIndexes = chosenWorld === null ? WORLD_BUILDERS.map((_, index) => index) : [Number(chosenWorld) - 1];
    const startedAt = performance.now();
    const pictures = await renderedLight(worldIndexes, samples);
    fs.mkdirSync(directory, {recursive: true});
    for (const [worldIndex, light] of pictures) {
        const file = `${directory}/world${worldIndex + 1}.jpg`;
        const jpeg = encodeJpeg(PICTURE_WIDTH, PICTURE_HEIGHT, develop(light, WORLD_BUILDERS[worldIndex]().grade), {quality: JPEG_QUALITY, chromaSubsampling: "4:4:4"});
        fs.writeFileSync(file, jpeg);
        console.log(`wrote ${file} (${jpeg.length} bytes)`);
    }
    console.log(`rendered ${samples} samples per pixel in ${((performance.now() - startedAt) / MILLISECONDS_PER_SECOND).toFixed(1)} s`);
}

void writeBackdrops();

import {mkdirSync, writeFileSync} from "fs";
import {join} from "path";
import {deflateSync} from "zlib";
import {encodePng} from "../../src/engine/assets";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import type {PixelFrame} from "../../src/backends/pixels";
import {DOCS_FOLDER, runExampleOnPixels} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";

const PICTURES_FOLDER = "images";
const PICTURE_SIZE = {widthPx: 1280, heightPx: 768};

interface ExamplePicture {
    readonly name: string;
    play(run: ExampleRun<PixelFrame>): void;
}

function hold(run: ExampleRun<PixelFrame>, key: Key, ticks: number): void {
    run.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    run.runTicks(ticks);
    run.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    run.runTicks(1);
}

function clickAt(run: ExampleRun<PixelFrame>, x: number, y: number, ticks: number): void {
    run.input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    run.runTicks(1);
    run.input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    run.runTicks(ticks);
}

const PICTURES: readonly ExamplePicture[] = [
    {
        name: "first-game",
        play: run => {
            hold(run, Key.Right, 55);
            hold(run, Key.Down, 25);
            hold(run, Key.Left, 40);
        },
    },
    {
        name: "flock",
        play: run => {
            run.runTicks(20);
            clickAt(run, 34, 12, 50);
        },
    },
    {
        name: "crate-tower",
        play: run => {
            run.runTicks(10);
            clickAt(run, 41, 14, 25);
            clickAt(run, 44, 11, 32);
        },
    },
];

export function deflated(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
    return new Uint8Array(deflateSync(bytes));
}

async function drawPicture({name, play}: ExamplePicture): Promise<void> {
    const run = await runExampleOnPixels(join("examples", name), PICTURE_SIZE);
    play(run);
    const frame = run.lastFrame();
    if (frame === undefined) throw new Error(`${name} drew no frame`);
    writeFileSync(join(DOCS_FOLDER, PICTURES_FOLDER, `${name}.png`), encodePng(frame.widthPx, frame.heightPx, new Uint8Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.rgba.byteLength), deflated));
}

async function drawPictures(): Promise<void> {
    mkdirSync(join(DOCS_FOLDER, PICTURES_FOLDER), {recursive: true});
    for (const picture of PICTURES) await drawPicture(picture);
}

if (require.main === module) void drawPictures();

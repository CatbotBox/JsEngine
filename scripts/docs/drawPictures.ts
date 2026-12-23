import {mkdirSync, writeFileSync} from "fs";
import {join} from "path";
import {deflateSync} from "zlib";
import {encodePng} from "../../src/engine/assets";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {SCENE_FILE_SUFFIX} from "../../src/engine/project/projectManifest";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import {DOCS_FOLDER, runExampleOnPixels} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";

const PICTURES_FOLDER = "images";
const PICTURE_SIZE = {widthPx: 1280, heightPx: 768};
const TOWER_PICTURE_SIZE = {widthPx: 1280, heightPx: 640};
const WIDE_PICTURE_SIZE = {widthPx: 1280, heightPx: 512};
const PHYSICS_EXAMPLE = "physics";

interface ExamplePicture {
    readonly example: string;
    readonly scene?: string;
    readonly size: PixelPresenterSize;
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
        example: "first-game",
        size: PICTURE_SIZE,
        play: run => {
            hold(run, Key.Right, 55);
            hold(run, Key.Down, 25);
            hold(run, Key.Left, 40);
        },
    },
    {
        example: "flock",
        size: PICTURE_SIZE,
        play: run => {
            run.runTicks(20);
            clickAt(run, 34, 12, 50);
        },
    },
    {
        example: PHYSICS_EXAMPLE,
        scene: "tower",
        size: TOWER_PICTURE_SIZE,
        play: run => {
            run.runTicks(10);
            clickAt(run, 38, 16, 3);
            clickAt(run, 43, 15, 55);
            clickAt(run, 44, 8, 24);
        },
    },
    {example: PHYSICS_EXAMPLE, scene: "bodies", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(75)},
    {example: PHYSICS_EXAMPLE, scene: "colliders", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(120)},
    {example: PHYSICS_EXAMPLE, scene: "friction", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(30)},
    {example: PHYSICS_EXAMPLE, scene: "bounce", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(92)},
    {
        example: PHYSICS_EXAMPLE,
        scene: "wall",
        size: WIDE_PICTURE_SIZE,
        play: run => {
            run.runTicks(10);
            clickAt(run, 44, 12, 27);
            clickAt(run, 34, 10, 15);
        },
    },
    {example: PHYSICS_EXAMPLE, scene: "touch", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(54)},
];

export function deflated(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
    return new Uint8Array(deflateSync(bytes));
}

async function drawPicture({example, scene, size, play}: ExamplePicture): Promise<void> {
    const name = scene === undefined ? example : `${example}-${scene}`;
    const run = await runExampleOnPixels(join("examples", example), size, undefined, scene && join("scenes", scene + SCENE_FILE_SUFFIX));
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

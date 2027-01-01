import {mkdirSync, writeFileSync} from "fs";
import {dirname, join} from "path";
import {deflateSync} from "zlib";
import {encodePng} from "../../src/engine/assets";
import {Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {SCENE_FILE_SUFFIX} from "../../src/engine/project/projectManifest";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import {blueprintPictureFile, drawBlueprintPictures} from "./blueprintPictures";
import {DOCS_FOLDER, runExampleOnPixels} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";

const PICTURES_FOLDER = "images";
const BLUEPRINTS_NAME = "blueprints";
const PICTURE_SIZE = {widthPx: 1280, heightPx: 768};
const TOWER_PICTURE_SIZE = {widthPx: 1280, heightPx: 640};
const WIDE_PICTURE_SIZE = {widthPx: 1280, heightPx: 512};
const PHYSICS_EXAMPLE = "physics";
const STREET_EXAMPLE = "street";
const FIGURE_EXAMPLE = "figure";
const TICKS_TO_DRAW = 5;

interface ExamplePicture {
    readonly example: string;
    readonly scene?: string;
    readonly moment?: string;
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
        example: "first-game-blueprints",
        size: PICTURE_SIZE,
        play: run => {
            hold(run, Key.Right, 55);
            hold(run, Key.Down, 25);
            hold(run, Key.Left, 90);
            hold(run, Key.Up, 45);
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
    {example: STREET_EXAMPLE, scene: "street", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(TICKS_TO_DRAW)},
    {
        example: STREET_EXAMPLE,
        scene: "street",
        moment: "built",
        size: WIDE_PICTURE_SIZE,
        play: run => {
            for (let house = 0; house < 4; house++) hold(run, Key.Enter, TICKS_TO_DRAW);
        },
    },
    {example: STREET_EXAMPLE, scene: "night", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(TICKS_TO_DRAW)},
    {example: FIGURE_EXAMPLE, scene: "walk", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(50)},
    {example: FIGURE_EXAMPLE, scene: "walk", moment: "step", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(74)},
    {example: FIGURE_EXAMPLE, scene: "clips", size: WIDE_PICTURE_SIZE, play: run => run.runTicks(27)},
    {
        example: FIGURE_EXAMPLE,
        scene: "move",
        size: WIDE_PICTURE_SIZE,
        play: run => {
            run.runTicks(10);
            run.input.enqueue({type: "keyDown", key: Key.Right, repeat: false, ...NO_MODIFIERS});
            run.runTicks(40);
            run.input.enqueue({type: "keyDown", key: Key.Space, repeat: false, ...NO_MODIFIERS});
            run.runTicks(14);
        },
    },
];

export function deflated(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
    return new Uint8Array(deflateSync(bytes));
}

function pictureName({example, scene, moment = scene}: ExamplePicture): string {
    return moment === undefined ? example : `${example}-${moment}`;
}

async function drawPicture(picture: ExamplePicture): Promise<void> {
    const {example, scene, size, play} = picture, name = pictureName(picture);
    const run = await runExampleOnPixels(join("examples", example), size, undefined, scene && join("scenes", scene + SCENE_FILE_SUFFIX));
    play(run);
    const frame = run.lastFrame();
    if (frame === undefined) throw new Error(`${name} drew no frame`);
    writeFileSync(join(DOCS_FOLDER, PICTURES_FOLDER, `${name}.png`), encodePng(frame.widthPx, frame.heightPx, new Uint8Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.rgba.byteLength), deflated));
}

async function drawPictures(names: readonly string[]): Promise<void> {
    mkdirSync(join(DOCS_FOLDER, PICTURES_FOLDER), {recursive: true});
    const wanted = names.length === 0 ? PICTURES : PICTURES.filter(picture => names.includes(pictureName(picture)));
    for (const picture of wanted) await drawPicture(picture);
    if (names.length > 0 && !names.includes(BLUEPRINTS_NAME)) return;
    for (const {picture, widthPx, heightPx, rgba} of await drawBlueprintPictures()) {
        const file = blueprintPictureFile(picture);
        mkdirSync(dirname(file), {recursive: true});
        writeFileSync(file, encodePng(widthPx, heightPx, rgba, deflated));
    }
}

if (require.main === module) void drawPictures(process.argv.slice(2)).then(() => process.exit());

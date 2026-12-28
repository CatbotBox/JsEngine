import {readFileSync} from "fs";
import {join} from "path";
import {inflate} from "../../src/engine/assets/image/inflate";
import {decodePng} from "../../src/engine/assets/image/png";
import {Color} from "../../src/engine/rendering";
import type {SquareImage} from "../../src/toolchain/build/squareImage";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {OPAQUE_ALPHA, RGBA_CHANNELS} from "../appIconDrawing";
import {enlargedArt, PLAIN_STAMP, stampOnArt} from "../iconArt";
import type {ArtPicture, ArtPoint, StampStyle} from "../iconArt";

export interface SwarmIconLayout {
    readonly sizePx: number;
    readonly screenPxPerArtPx: number;
    readonly fightMoved: ArtPoint;
}

interface SheetFrame {
    readonly sheet: string;
    readonly sizeArtPx: number;
    readonly column: number;
    readonly row: number;
}

interface PlacedFrame extends SheetFrame {
    readonly at: ArtPoint;
}

interface Star {
    readonly at: ArtPoint;
    readonly color: Color;
}

const HALF = 0.5;
const SIDES = 2;
const SPRITES_FOLDER = join(REPO_ROOT, "demo", "swarm", "sprites");
const SPACE = Color.hex("#0a0a20");
const WHITE_STAR = Color.WHITE;
const BLUE_STAR = Color.hex("#8c96dc");
const UP_RIGHT_ROW = 28;
const DOWN_LEFT_ALIEN_ROW = 6;
const DOWN_ALIEN_ROW = 4;
const LEFT_ALIEN_ROW = 8;
const ALIEN = {sheet: "swarmer", sizeArtPx: 18} as const;
const STAR_ART_PX = 1;
const MIDDLE: ArtPoint = {x: 0, y: 0};
const NEBULA_AT: ArtPoint = {x: 70, y: 34};
const PLANET_AT: ArtPoint = {x: 36, y: 49};

const FIGHT: readonly PlacedFrame[] = [
    {...ALIEN, column: 1, row: DOWN_LEFT_ALIEN_ROW, at: {x: 13, y: -11}},
    {...ALIEN, column: 0, row: DOWN_ALIEN_ROW, at: {x: -8, y: -14}},
    {...ALIEN, column: 2, row: LEFT_ALIEN_ROW, at: {x: 17, y: 8}},
    {sheet: "bullet", sizeArtPx: 15, column: 0, row: UP_RIGHT_ROW, at: {x: 3.5, y: -2.5}},
    {sheet: "interceptor", sizeArtPx: 24, column: 0, row: UP_RIGHT_ROW, at: {x: -6, y: 6}},
];

const STARS: readonly Star[] = [
    {at: {x: -15.5, y: -2.5}, color: BLUE_STAR},
    {at: {x: 1.5, y: -16.5}, color: WHITE_STAR},
    {at: {x: 16.5, y: -1.5}, color: WHITE_STAR},
    {at: {x: -16.5, y: 14.5}, color: WHITE_STAR},
];

function sheetImage(name: string): ArtPicture {
    const {width, height, rgba} = decodePng(new Uint8Array(readFileSync(join(SPRITES_FOLDER, `${name}.png`))), {inflate});
    return {sizeX: width, sizeY: height, rgba};
}

function solid(tint: Color): StampStyle {
    return {...PLAIN_STAMP, tint};
}

function whiteArt(sizeArtPx: number): ArtPicture {
    return {sizeX: sizeArtPx, sizeY: sizeArtPx, rgba: new Uint8Array(sizeArtPx * sizeArtPx * RGBA_CHANNELS).fill(OPAQUE_ALPHA)};
}

function frameImage({sheet, sizeArtPx, column, row}: SheetFrame): ArtPicture {
    const {sizeX, rgba: sheetRgba} = sheetImage(sheet), rgba = new Uint8Array(sizeArtPx * sizeArtPx * RGBA_CHANNELS);
    for (let y = 0; y < sizeArtPx; y++) {
        const from = ((row * sizeArtPx + y) * sizeX + column * sizeArtPx) * RGBA_CHANNELS;
        rgba.set(sheetRgba.subarray(from, from + sizeArtPx * RGBA_CHANNELS), y * sizeArtPx * RGBA_CHANNELS);
    }
    return {sizeX: sizeArtPx, sizeY: sizeArtPx, rgba};
}

export function swarmIconPicture({sizePx, screenPxPerArtPx, fightMoved}: SwarmIconLayout): SquareImage {
    const sizeArtPx = Math.ceil(sizePx * HALF / screenPxPerArtPx) * SIDES, picture = whiteArt(sizeArtPx);
    stampOnArt(picture, whiteArt(sizeArtPx), MIDDLE, solid(SPACE));
    stampOnArt(picture, sheetImage("nebulaViolet"), NEBULA_AT, PLAIN_STAMP);
    stampOnArt(picture, sheetImage("planetViolet"), PLANET_AT, PLAIN_STAMP);
    for (const {at, color} of STARS) stampOnArt(picture, whiteArt(STAR_ART_PX), at, solid(color));
    for (const placed of FIGHT) stampOnArt(picture, frameImage(placed), {x: placed.at.x + fightMoved.x, y: placed.at.y + fightMoved.y}, PLAIN_STAMP);
    return enlargedArt(picture, sizePx, screenPxPerArtPx);
}

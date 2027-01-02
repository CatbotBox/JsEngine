import {Random} from "../../../src/engine/math";
import {Color} from "../../../src/engine/rendering";
import type {HexColorText} from "../../../src/engine/rendering";
import {Canvas} from "../../shopkeeper/art/canvas";
import type {Layer, Picture} from "../../shopkeeper/art/canvas";
import {flatRgb} from "../../shopkeeper/art/ink";
import {
    FLOOR, FLOOR_DARK, FLOOR_LIGHT, FLOOR_STONE, PLATE, PLATE_LIGHT, PLATE_RIVET, PLATE_SEAM, ROCK_DENT, ROCK_FACE, ROCK_FACE_LIGHT, ROCK_RIM, ROCK_SPECK, ROCK_TOP,
    SOFT_DENT, SOFT_FACE, SOFT_FACE_LIGHT, SOFT_RIM, SOFT_SPECK, SOFT_TOP, TILE_PX, WALL_DENT, WALL_FACE, WALL_FACE_LIGHT, WALL_RIM, WALL_SPECK, WALL_TOP,
} from "./palette";

const SHEET_COLUMNS = 8;
const EDGE_PICTURES = 16;
const SHEET_ROWS = 7;
const ABOVE = 1, RIGHT = 2, BELOW = 4, LEFT = 8;
const RIM_PX = 2;
const FACE_PX = 9;
const CORNER_PX = 6;
const TEXTURE_SEED = 11;
const SPECKS = 9;
const SOFT_SPECKS = 40;
const PATCH_SPECKS = 26;
const STONES = 4;
const LARGEST_SPECK_PX = 4;
const FACE_CRACK_SPACING_PX = 8;
const RIVET_PX = 3;
const RIVET_INSET_PX = 4;

interface WallLook {
    readonly top: HexColorText;
    readonly speck: HexColorText;
    readonly dent: HexColorText;
    readonly rim: HexColorText;
    readonly face: HexColorText;
    readonly faceLight: HexColorText;
}

type DrawTile = (put: (x: number, y: number, color: HexColorText) => void) => void;

const ROCK: WallLook = {top: ROCK_TOP, speck: ROCK_SPECK, dent: ROCK_DENT, rim: ROCK_RIM, face: ROCK_FACE, faceLight: ROCK_FACE_LIGHT};
const SOFT_ROCK: WallLook = {top: SOFT_TOP, speck: SOFT_SPECK, dent: SOFT_DENT, rim: SOFT_RIM, face: SOFT_FACE, faceLight: SOFT_FACE_LIGHT};
const MACHINE_WALL: WallLook = {top: WALL_TOP, speck: WALL_SPECK, dent: WALL_DENT, rim: WALL_RIM, face: WALL_FACE, faceLight: WALL_FACE_LIGHT};

function specks(random: Random, count: number, put: (x: number, y: number, isLight: boolean) => void): void {
    for (let speck = 0; speck < count; speck++) {
        const left = random.indexBelow(TILE_PX), top = random.indexBelow(TILE_PX), width = 1 + random.indexBelow(LARGEST_SPECK_PX), isLight = speck % 2 === 0;
        for (let x = 0; x < width; x++) put((left + x) % TILE_PX, top, isLight);
    }
}

function isCutCorner(x: number, y: number, edges: number): boolean {
    const fromLeft = x, fromRight = TILE_PX - 1 - x, fromTop = y, fromBottom = TILE_PX - 1 - y;
    const isCut = (across: number, acrossEdge: number, down: number, downEdge: number): boolean => (edges & acrossEdge) === 0 && (edges & downEdge) === 0
        && across < CORNER_PX && down < CORNER_PX && (CORNER_PX - across) ** 2 + (CORNER_PX - down) ** 2 > CORNER_PX ** 2;
    return isCut(fromLeft, LEFT, fromTop, ABOVE) || isCut(fromRight, RIGHT, fromTop, ABOVE) || isCut(fromLeft, LEFT, fromBottom, BELOW) || isCut(fromRight, RIGHT, fromBottom, BELOW);
}

function wallTile({top, speck, dent, rim, face, faceLight}: WallLook, edges: number, speckCount: number = SPECKS): DrawTile {
    return put => {
        for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) put(x, y, top);
        specks(new Random(TEXTURE_SEED), speckCount, (x, y, isLight) => put(x, y, isLight ? speck : dent));
        for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) {
            const isFace = (edges & BELOW) === 0 && y >= TILE_PX - FACE_PX, isFaceEdge = (edges & BELOW) === 0 && y < TILE_PX - FACE_PX && y >= TILE_PX - FACE_PX - RIM_PX;
            const isRim = (edges & ABOVE) === 0 && y < RIM_PX || (edges & LEFT) === 0 && x < RIM_PX || (edges & RIGHT) === 0 && x >= TILE_PX - RIM_PX;
            if (isFace) put(x, y, (x + Math.floor(y / RIM_PX)) % FACE_CRACK_SPACING_PX === 0 ? faceLight : face);
            else if (isRim || isFaceEdge) put(x, y, rim);
            if (isCutCorner(x, y, edges)) put(x, y, rim);
        }
    };
}

function floorTile(seed: number, count: number, stones: number): DrawTile {
    return put => {
        const random = new Random(seed);
        for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) put(x, y, FLOOR);
        specks(random, count, (x, y, isLight) => put(x, y, isLight ? FLOOR_LIGHT : FLOOR_DARK));
        for (let stone = 0; stone < stones; stone++) {
            const left = 2 + random.indexBelow(TILE_PX - 8), top = 2 + random.indexBelow(TILE_PX - 8);
            for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) put(left + x, top + y, y === 0 ? FLOOR_LIGHT : FLOOR_STONE);
        }
    };
}

function plateTile(hasRivets: boolean): DrawTile {
    return put => {
        for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) put(x, y, x === 0 || y === 0 ? PLATE_SEAM : x === 1 || y === 1 ? PLATE_LIGHT : PLATE);
        if (!hasRivets) return;
        for (const left of [RIVET_INSET_PX, TILE_PX - RIVET_INSET_PX - RIVET_PX + 1]) for (const top of [RIVET_INSET_PX, TILE_PX - RIVET_INSET_PX - RIVET_PX + 1]) {
            for (let y = 0; y < RIVET_PX; y++) for (let x = 0; x < RIVET_PX; x++) put(left + x, top + y, PLATE_RIVET);
        }
    };
}

const TILES: readonly DrawTile[] = [
    ...Array.from({length: EDGE_PICTURES}, (_, edges) => wallTile(ROCK, edges)),
    ...Array.from({length: EDGE_PICTURES}, (_, edges) => wallTile(MACHINE_WALL, edges)),
    floorTile(1, SPECKS, 0),
    floorTile(2, PATCH_SPECKS, 0),
    floorTile(3, SPECKS, STONES),
    plateTile(false),
    plateTile(true),
    ...Array.from({length: EDGE_PICTURES}, (_, edges) => wallTile(SOFT_ROCK, edges, SOFT_SPECKS)),
];

export function refusedRock(): Picture {
    return new Canvas(TILE_PX, TILE_PX).detail((layer: Layer) => floorTile(3, SPECKS, STONES)((x, y, color) => layer.put(x, y, flatRgb(Color.hex(color)))));
}

export function tileSheet(): Picture {
    return new Canvas(SHEET_COLUMNS * TILE_PX, SHEET_ROWS * TILE_PX).detail((layer: Layer) => TILES.forEach((draw, index) => {
        const left = index % SHEET_COLUMNS * TILE_PX, top = Math.floor(index / SHEET_COLUMNS) * TILE_PX;
        draw((x, y, color) => layer.put(left + x, top + y, flatRgb(Color.hex(color))));
    }));
}

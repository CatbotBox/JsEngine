import {TankShapeKind} from "../../generated/resources";
import {DIRECTIONS} from "../directions";

export const NO_BARREL_ORDER = 0;

export const TankPart = {
    None: 0,
    Tread: 1,
    TreadLink: 2,
    Hull: 3,
    Deck: 4,
    Turret: 5,
    Barrel: 6,
} as const;

export type TankPart = typeof TankPart[keyof typeof TankPart];

export interface TankParts {
    readonly imagePixels: number;
    readonly body: Uint8Array;
    readonly barrelOrder: Uint8Array;
    readonly barrelPixels: number;
}

interface OctantArt {
    readonly body: readonly string[];
    readonly barrel: readonly string[];
}

const STANDARD_EAST: OctantArt = {
    body: [
        ".........",
        ".........",
        "..TtTtT..",
        "..HDUDD..",
        "..HUUUD..",
        "..HDUDD..",
        "..TtTtT..",
        ".........",
        ".........",
    ],
    barrel: [
        ".........",
        ".........",
        ".........",
        ".........",
        ".....1234",
        ".........",
        ".........",
        ".........",
        ".........",
    ],
};

const STANDARD_EAST_SOUTH_EAST: OctantArt = {
    body: [
        ".........",
        "...T.....",
        "...HtT...",
        "..HDUDtT.",
        "..HUUUD..",
        ".TtDUDD..",
        "...TtD...",
        ".....T...",
        ".........",
    ],
    barrel: [
        ".........",
        ".........",
        ".........",
        ".........",
        ".....12..",
        ".......34",
        ".........",
        ".........",
        ".........",
    ],
};

const STANDARD_SOUTH_EAST: OctantArt = {
    body: [
        ".........",
        "....T....",
        "...HDt...",
        "..HHUDT..",
        ".TDUUUDt.",
        "..tDUDD..",
        "...TDD...",
        "....t....",
        ".........",
    ],
    barrel: [
        ".........",
        ".........",
        ".........",
        ".........",
        ".........",
        ".....1...",
        "......2..",
        ".......3.",
        "........4",
    ],
};

const HEAVY_EAST: OctantArt = {
    body: [
        "...........",
        "...........",
        "..TtTtTtT..",
        "..TTTTTTT..",
        "..HDUUUDD..",
        "..HUUUUDD..",
        "..HDUUUDD..",
        "..TTTTTTT..",
        "..TtTtTtT..",
        "...........",
        "...........",
    ],
    barrel: [
        "...........",
        "...........",
        "...........",
        "...........",
        "...........",
        "......12345",
        "...........",
        "...........",
        "...........",
        "...........",
        "...........",
    ],
};

const HEAVY_EAST_SOUTH_EAST: OctantArt = {
    body: [
        "...........",
        "...tT......",
        "...TTtT....",
        "...HDTTtTt.",
        "..HDUUUDTT.",
        "..HDUUUDD..",
        ".TTDUUUDD..",
        ".tTtTTDD...",
        "....TtTT...",
        "......Tt...",
        "...........",
    ],
    barrel: [
        "...........",
        "...........",
        "...........",
        "...........",
        "...........",
        "......1....",
        ".......23..",
        ".........45",
        "...........",
        "...........",
        "...........",
    ],
};

const HEAVY_SOUTH_EAST: OctantArt = {
    body: [
        "...........",
        ".....T.....",
        "....HTt....",
        "...HDDTT...",
        "..HDUUDTt..",
        ".TTDUUUDTT.",
        "..tTDUDDD..",
        "...TTDDD...",
        "....tTD....",
        ".....T.....",
        "...........",
    ],
    barrel: [
        "...........",
        "...........",
        "...........",
        "...........",
        "...........",
        "...........",
        "......1....",
        ".......2...",
        "........3..",
        ".........4.",
        "...........",
    ],
};

const OCTANTS_BY_SHAPE: Readonly<Record<TankShapeKind, readonly OctantArt[]>> = {
    [TankShapeKind.Standard]: [STANDARD_EAST, STANDARD_EAST_SOUTH_EAST, STANDARD_SOUTH_EAST],
    [TankShapeKind.Heavy]: [HEAVY_EAST, HEAVY_EAST_SOUTH_EAST, HEAVY_SOUTH_EAST],
};
const PART_OF_CHAR: Readonly<Record<string, TankPart>> = {
    ".": TankPart.None,
    "T": TankPart.Tread,
    "t": TankPart.TreadLink,
    "H": TankPart.Hull,
    "D": TankPart.Deck,
    "U": TankPart.Turret,
};
const EMPTY_CHAR = ".";
const QUARTER_TURNS = 4;
const DIRECTIONS_PER_QUARTER_TURN = DIRECTIONS / QUARTER_TURNS;
const TRANSPOSED_OCTANT = 3;
const LAST_PIXEL_OFFSET = 1;

function partsOf(art: OctantArt): TankParts {
    const imagePixels = art.body.length, pixelCount = imagePixels * imagePixels;
    const body = new Uint8Array(pixelCount), barrelOrder = new Uint8Array(pixelCount);
    let barrelPixels = 0;
    for (let y = 0; y < imagePixels; y++) {
        for (let x = 0; x < imagePixels; x++) {
            const at = y * imagePixels + x, bodyChar = art.body[y][x], barrelChar = art.barrel[y][x];
            const part = PART_OF_CHAR[bodyChar];
            if (part === undefined) throw new Error(`tank art has an unknown part "${bodyChar}" at ${x},${y}`);
            body[at] = part;
            if (barrelChar === EMPTY_CHAR) continue;
            barrelOrder[at] = Number(barrelChar);
            barrelPixels++;
        }
    }
    return {imagePixels, body, barrelOrder, barrelPixels};
}

function remapped(parts: TankParts, sourceOf: (x: number, y: number) => number): TankParts {
    const pixels = parts.imagePixels, body = new Uint8Array(pixels * pixels), barrelOrder = new Uint8Array(pixels * pixels);
    for (let y = 0; y < pixels; y++) {
        for (let x = 0; x < pixels; x++) {
            const at = y * pixels + x, from = sourceOf(x, y);
            body[at] = parts.body[from];
            barrelOrder[at] = parts.barrelOrder[from];
        }
    }
    return {imagePixels: pixels, body, barrelOrder, barrelPixels: parts.barrelPixels};
}

function transposed(parts: TankParts): TankParts {
    return remapped(parts, (x, y) => x * parts.imagePixels + y);
}

function quarterTurned(parts: TankParts): TankParts {
    return remapped(parts, (x, y) => (parts.imagePixels - LAST_PIXEL_OFFSET - x) * parts.imagePixels + y);
}

function quarterOf(octants: readonly OctantArt[], octant: number): TankParts {
    return octant === TRANSPOSED_OCTANT ? transposed(partsOf(octants[DIRECTIONS_PER_QUARTER_TURN - octant])) : partsOf(octants[octant]);
}

export function tankPartsFacing(shape: TankShapeKind, direction: number): TankParts {
    let parts = quarterOf(OCTANTS_BY_SHAPE[shape], direction % DIRECTIONS_PER_QUARTER_TURN);
    for (let turn = 0; turn < Math.floor(direction / DIRECTIONS_PER_QUARTER_TURN); turn++) parts = quarterTurned(parts);
    return parts;
}

export function partAt(parts: TankParts, at: number, retractedBarrelPixels: number): TankPart {
    const order = parts.barrelOrder[at];
    return order !== NO_BARREL_ORDER && order <= parts.barrelPixels - retractedBarrelPixels ? TankPart.Barrel : parts.body[at] as TankPart;
}

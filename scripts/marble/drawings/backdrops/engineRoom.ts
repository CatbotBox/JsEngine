import type {HexColor, Part} from "../picture";
import {box, disc, polygon, stroke} from "../shapes";
import type {Point} from "../shapes";
import {filled, PICTURE_FRAME, shadowed} from "./backdropScene";
import type {BackdropScene} from "./backdropScene";

const WALL: HexColor = "#10242a";
const PLATE: HexColor = "#142b32";
const SEAM: HexColor = "#0a181d";
const SHADOW: HexColor = "#08141a";
const STEEL: HexColor = "#21464f";
const PALE_STEEL: HexColor = "#2f5d66";
const BRONZE: HexColor = "#4f3d28";
const PALE_BRONZE: HexColor = "#695236";
const COPPER: HexColor = "#5e3329";
const PALE_COPPER: HexColor = "#7a4636";
const LAMP: HexColor = "#8c7340";

const PLATE_COLUMNS = 5;
const PLATE_ROWS = 3;
const PLATE_WIDTH = 72;
const PLATE_HEIGHT = 52;
const PIPE_THICKNESS = 12;
const PIPE_SHINE_THICKNESS = 3;
const PIPE_SHINE_SHIFT = 2.5;
const FLANGE_LENGTH = 6;
const FLANGE_WIDTH = 18;

const PLATES: readonly Part[] = Array.from({length: PLATE_COLUMNS * PLATE_ROWS}, (_, index): Part[] => {
    const column = index % PLATE_COLUMNS, row = Math.floor(index / PLATE_COLUMNS);
    const left = PICTURE_FRAME.left + column * PLATE_WIDTH, top = PICTURE_FRAME.top + row * PLATE_HEIGHT;
    return [
        [box(left, top, PLATE_WIDTH, PLATE_HEIGHT), (column + row) % 2 === 0 ? WALL : PLATE],
        [box(left, top, PLATE_WIDTH, 1), SEAM],
        [box(left, top, 1, PLATE_HEIGHT), SEAM],
    ];
}).flat();

const GEAR = {
    outerRadius: 1.16,
    rootRadius: 0.96,
    toothRootWidth: 1.3,
    toothTipWidth: 0.8,
    face: 0.8,
    hub: 0.22,
    axle: 0.1,
    holes: {count: 5, distance: 0.52, radius: 0.17, turnedRadians: 0.3},
} as const;
const GAUGE = {rim: 3, needleThickness: 2, needleX: 0.4, needleY: 0.45, pinRadius: 2} as const;

interface GearLook {
    readonly teeth: number;
    readonly rim: HexColor;
    readonly face: HexColor;
}

function gear(x: number, y: number, radius: number, {teeth, rim, face}: GearLook): readonly Part[] {
    const toothHalfTurn = Math.PI / teeth / 2, outer = radius * GEAR.outerRadius;
    const at = (angle: number, distance: number): Point => [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance];
    const toothed = Array.from({length: teeth}, (_, tooth): Point[] => {
        const angle = tooth / teeth * 2 * Math.PI;
        return [
            at(angle - toothHalfTurn * GEAR.toothRootWidth, radius * GEAR.rootRadius),
            at(angle - toothHalfTurn * GEAR.toothTipWidth, outer),
            at(angle + toothHalfTurn * GEAR.toothTipWidth, outer),
            at(angle + toothHalfTurn * GEAR.toothRootWidth, radius * GEAR.rootRadius),
        ];
    }).flat();
    const holes = Array.from({length: GEAR.holes.count}, (_, hole): Part => {
        const [holeX, holeY] = at(hole / GEAR.holes.count * 2 * Math.PI + GEAR.holes.turnedRadians, radius * GEAR.holes.distance);
        return [disc(holeX, holeY, radius * GEAR.holes.radius), SHADOW];
    });
    return [
        ...shadowed(SHADOW, [[polygon(...toothed), rim]]),
        [disc(x, y, radius * GEAR.face), face],
        ...holes,
        [disc(x, y, radius * GEAR.hub), rim],
        [disc(x, y, radius * GEAR.axle), SHADOW],
    ];
}

function uprightPipe(x: number, top: number, bottom: number, flanges: readonly number[]): readonly Part[] {
    const pipe: Part = [box(x - PIPE_THICKNESS / 2, top, PIPE_THICKNESS, bottom - top), COPPER];
    const rings = flanges.map((y): Part => [box(x - FLANGE_WIDTH / 2, y, FLANGE_WIDTH, FLANGE_LENGTH, 1), PALE_COPPER]);
    return [
        ...shadowed(SHADOW, [pipe, ...rings]),
        [stroke(PIPE_SHINE_THICKNESS, [x + PIPE_SHINE_SHIFT, top], [x + PIPE_SHINE_SHIFT, bottom]), PALE_COPPER],
        ...rings,
    ];
}

function gauge(x: number, y: number, radius: number): readonly Part[] {
    return [
        ...shadowed(SHADOW, [[disc(x, y, radius), PALE_STEEL]]),
        [disc(x, y, radius - GAUGE.rim), SEAM],
        [stroke(GAUGE.needleThickness, [x, y], [x + radius * GAUGE.needleX, y - radius * GAUGE.needleY]), LAMP],
        [disc(x, y, GAUGE.pinRadius), PALE_STEEL],
    ];
}

const BRONZE_GEAR: GearLook = {teeth: 12, rim: BRONZE, face: PALE_BRONZE};
const STEEL_GEAR: GearLook = {teeth: 10, rim: STEEL, face: PALE_STEEL};

export const ENGINE_ROOM: BackdropScene = {
    name: "world2",
    parts: [
        filled(WALL),
        ...PLATES,
        ...uprightPipe(48, PICTURE_FRAME.top, 40, [20]),
        ...gauge(16, 22, 13),
        ...gear(18, 78, 26, BRONZE_GEAR),
        ...gear(40, 122, 17, STEEL_GEAR),
        ...uprightPipe(210, PICTURE_FRAME.top, 150, [14, 128]),
        ...gear(240, 40, 22, STEEL_GEAR),
        ...gear(238, 108, 28, BRONZE_GEAR),
        ...gear(-30, 40, 20, STEEL_GEAR),
        ...gauge(286, 70, 13),
    ],
};

import type {HexColor, Part} from "../picture";
import {box, disc, polygon, stroke} from "../shapes";
import type {Point, Shape} from "../shapes";
import {filled, PICTURE_FRAME} from "./backdropScene";
import type {BackdropScene} from "./backdropScene";

const NIGHT: HexColor = "#1a1030";
const DUSK: HexColor = "#201438";
const DAWN: HexColor = "#281a42";
const CLOUD: HexColor = "#33234f";
const PALE_CLOUD: HexColor = "#3f2d5e";
const GRASS: HexColor = "#1f4a44";
const PALE_GRASS: HexColor = "#2d6152";
const ROCK: HexColor = "#3a2a4a";
const DARK_ROCK: HexColor = "#2a1d3a";
const TRUNK: HexColor = "#4c3340";
const BLOSSOM: HexColor = "#6b3a5c";
const PALE_BLOSSOM: HexColor = "#854b6e";

const {left: LEFT, width: WIDTH} = PICTURE_FRAME;
const STAR_RADIUS = 1.1;
const STARS = [[6, 12], [58, 8], [30, 62], [212, 20], [252, 56], [204, 92], [62, 104], [-20, 30], [290, 100], [128, 4]] as const;

const CLOUD_PUFFS = [{x: 0, y: 0, radius: 0.5}, {x: 0.6, y: -0.18, radius: 0.62}, {x: 1.3, y: 0, radius: 0.48}] as const;
const CLOUD_BASE = {left: -0.5, width: 2.3, height: 0.5} as const;
const TREE_TRUNK = {width: 0.16, height: 0.7} as const;
const TREE_CROWN = [
    {x: -0.28, y: -0.75, radius: 0.32, color: BLOSSOM},
    {x: 0.28, y: -0.8, radius: 0.32, color: BLOSSOM},
    {x: 0, y: -1.05, radius: 0.4, color: BLOSSOM},
    {x: 0.12, y: -1.13, radius: 0.22, color: PALE_BLOSSOM},
] as const;
const TURF_HEIGHT = 8;
const TURF_OVERHANG = 2;
const ISLAND_DEPTH = 0.55;
const ROCK_OUTLINE: readonly Point[] = [[-1, 0], [1, 0], [0.45, 0.6], [0.1, 1], [-0.5, 0.55]];
const SHADED_ROCK_OUTLINE: readonly Point[] = [[-1, 0], [-0.1, 0], [0.1, 1], [-0.5, 0.55]];
const LIT_TURF = {left: -0.3, width: 1.2, height: 3} as const;

function cloud(x: number, y: number, size: number, color: HexColor): readonly Part[] {
    const height = size * CLOUD_BASE.height;
    return [
        ...CLOUD_PUFFS.map((puff): Part => [disc(x + size * puff.x, y + size * puff.y, size * puff.radius), color]),
        [box(x + size * CLOUD_BASE.left, y, size * CLOUD_BASE.width, height, height / 2), color],
    ];
}

function island(x: number, y: number, width: number): readonly Part[] {
    const half = width / 2, depth = width * ISLAND_DEPTH, top = y - TURF_HEIGHT / 2;
    const scaled = (outline: readonly Point[]): Shape => polygon(...outline.map(([across, down]): Point => [x + across * half, y + down * depth]));
    return [
        [scaled(ROCK_OUTLINE), ROCK],
        [scaled(SHADED_ROCK_OUTLINE), DARK_ROCK],
        [box(x - half - TURF_OVERHANG, top, width + 2 * TURF_OVERHANG, TURF_HEIGHT, TURF_HEIGHT / 2), GRASS],
        [box(x + half * LIT_TURF.left, top, half * LIT_TURF.width, LIT_TURF.height, LIT_TURF.height / 2), PALE_GRASS],
    ];
}

function tree(x: number, y: number, size: number): readonly Part[] {
    const width = size * TREE_TRUNK.width, height = size * TREE_TRUNK.height;
    return [
        [box(x - width / 2, y - height, width, height), TRUNK],
        ...TREE_CROWN.map((puff): Part => [disc(x + size * puff.x, y + size * puff.y, size * puff.radius), puff.color]),
    ];
}

function pavilion(x: number, y: number): readonly Part[] {
    return [
        [box(x - 11, y - 18, 3, 18), ROCK],
        [box(x + 8, y - 18, 3, 18), ROCK],
        [polygon([x - 16, y - 17], [x, y - 29], [x + 16, y - 17]), BLOSSOM],
        [stroke(1.5, [x + 1, y - 27.5], [x + 14, y - 18]), PALE_BLOSSOM],
    ];
}

export const SKY_GARDEN: BackdropScene = {
    name: "world3",
    parts: [
        filled(NIGHT),
        [box(LEFT, 58, WIDTH, 100), DUSK],
        [box(LEFT, 112, WIDTH, 50), DAWN],
        ...STARS.map(([x, y]): Part => [disc(x, y, STAR_RADIUS), PALE_BLOSSOM]),
        ...cloud(-34, 24, 18, CLOUD),
        ...cloud(212, 8, 16, CLOUD),
        ...cloud(-4, 134, 30, CLOUD),
        ...cloud(212, 138, 30, CLOUD),
        ...cloud(22, 144, 24, PALE_CLOUD),
        ...cloud(250, 148, 24, PALE_CLOUD),
        ...island(30, 62, 48),
        ...tree(20, 59, 26),
        ...tree(42, 59, 16),
        ...island(230, 84, 42),
        ...pavilion(230, 81),
        ...island(236, 32, 26),
        ...tree(236, 29, 14),
        ...island(-28, 96, 30),
        ...island(288, 58, 26),
    ],
};

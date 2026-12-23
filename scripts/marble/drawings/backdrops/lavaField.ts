import type {HexColor, Part} from "../picture";
import {box, curveThrough, disc, polygon, stroke} from "../shapes";
import type {Point} from "../shapes";
import {filled} from "./backdropScene";
import type {BackdropScene} from "./backdropScene";

const BASALT: HexColor = "#1c0f16";
const PALE_BASALT: HexColor = "#22131a";
const DARK_BASALT: HexColor = "#140a10";
const EMBER: HexColor = "#5a2018";
const LAVA: HexColor = "#76301a";
const HOT_LAVA: HexColor = "#8f4722";
const STONE: HexColor = "#3a2430";
const PALE_STONE: HexColor = "#4a303c";
const ROOF: HexColor = "#55222a";

const RIVER_LAYERS = [[15, DARK_BASALT], [11, EMBER], [6.5, LAVA], [2, HOT_LAVA]] as const;

const LEFT_RIVER = curveThrough([-60, 30], [-30, 44], [-8, 36], [14, 52], [40, 46], [58, 66], [50, 92], [66, 116], [60, 156]);
const LEFT_BRANCH = curveThrough([50, 92], [26, 100], [10, 122], [-24, 126], [-60, 144]);
const RIGHT_RIVER = curveThrough([196, -10], [206, 18], [230, 30], [226, 56], [252, 70], [276, 62], [316, 78]);
const RIGHT_BRANCH = curveThrough([252, 70], [240, 98], [214, 112], [222, 156]);

function rivers(...courses: readonly (readonly Point[])[]): readonly Part[] {
    return RIVER_LAYERS.flatMap(([thickness, color]) => courses.map((course): Part => [stroke(thickness, ...course), color]));
}

function slab(color: HexColor, ...corners: readonly Point[]): Part {
    return [polygon(...corners), color];
}

const SLABS: readonly Part[] = [
    slab(PALE_BASALT, [-52, -6], [2, -6], [18, 18], [-6, 26], [-40, 30]),
    slab(PALE_BASALT, [30, -6], [86, -6], [80, 34], [48, 34]),
    slab(PALE_BASALT, [-52, 62], [-10, 54], [10, 76], [-10, 106], [-52, 116]),
    slab(PALE_BASALT, [84, 60], [136, 54], [152, 78], [138, 104], [92, 100]),
    slab(PALE_BASALT, [82, 112], [136, 116], [190, 104], [204, 150], [78, 150]),
    slab(PALE_BASALT, [164, 66], [212, 44], [238, 80], [204, 96], [162, 92]),
    slab(PALE_BASALT, [228, -6], [308, -6], [308, 50], [270, 50], [240, 20]),
    slab(PALE_BASALT, [150, -6], [184, -6], [194, 36], [160, 54]),
    slab(PALE_BASALT, [258, 92], [308, 90], [308, 150], [240, 150], [244, 116]),
];

const LIT_SIDE_START = 0.6;
const MERLONS = [0, 2, 4] as const;
const MERLONS_ACROSS = 5;
const WINDOW = {down: 0.3, height: 1.8} as const;
const ROOF_HEIGHT = 1.3;
const SHADOW_SHIFT = 3;

function towerWalls(left: number, top: number, width: number, height: number): readonly Part[] {
    return [
        [box(left - SHADOW_SHIFT, top + SHADOW_SHIFT, width, height), DARK_BASALT],
        [box(left, top, width, height), STONE],
        [box(left + width * LIT_SIDE_START, top, width * (1 - LIT_SIDE_START), height), PALE_STONE],
    ];
}

function tower(x: number, bottom: number, width: number, height: number): readonly Part[] {
    const left = x - width / 2, top = bottom - height, merlon = width / MERLONS_ACROSS;
    return [
        ...towerWalls(left, top, width, height),
        ...MERLONS.map((index): Part => [box(left + index * merlon, top - merlon, merlon, merlon), PALE_STONE]),
        [box(x - merlon / 2, top + height * WINDOW.down, merlon, merlon * WINDOW.height, merlon / 2), LAVA],
    ];
}

function spire(x: number, bottom: number, width: number, height: number): readonly Part[] {
    const left = x - width / 2, top = bottom - height;
    return [
        ...towerWalls(left, top, width, height),
        [polygon([left - SHADOW_SHIFT, top], [x, top - width * ROOF_HEIGHT], [left + width + SHADOW_SHIFT, top]), ROOF],
    ];
}

export const LAVA_FIELD: BackdropScene = {
    name: "world4",
    parts: [
        filled(BASALT),
        ...SLABS,
        ...rivers(LEFT_RIVER, LEFT_BRANCH, RIGHT_RIVER, RIGHT_BRANCH),
        ...spire(8, 34, 14, 20),
        ...tower(28, 38, 24, 26),
        ...tower(-22, 88, 20, 24),
        ...spire(34, 144, 13, 14),
        ...tower(244, 142, 26, 28),
        ...spire(244, 50, 14, 20),
        [disc(36, 74, 3), EMBER],
        [disc(262, 98, 3), EMBER],
    ],
};

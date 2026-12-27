import {Color} from "@jsengine/engine/rendering";
import type {Random} from "@jsengine/engine/math";
import {blob, box, crackFrom, crater, disc, line, scattered, stain} from "./artKit";
import type {ArtPart} from "./artParts";
import {ArenaTheme} from "./arenaThemes";

export interface GroundArea {
    readonly halfX: number;
    readonly halfY: number;
}

type GroundDresser = (area: GroundArea, random: Random) => readonly ArtPart[];

const ROAD_RGB = Color.hex("#45494d");
const ROAD_HALF_UNITS = 5;
const KERB_RGB = Color.hex("#7c8184");
const PAINT_RGB = Color.hex("#8f918c");
const LANE_RGB = Color.hex("#9a8445");
const EDGE_CLEARANCE_UNITS = 2.4;

function anywhere(area: GroundArea, random: Random): readonly [number, number] {
    const reachX = area.halfX - EDGE_CLEARANCE_UNITS, reachY = area.halfY - EDGE_CLEARANCE_UNITS;
    return [random.between(-reachX, reachX), random.between(-reachY, reachY)];
}

const dressTown: GroundDresser = (area, random) => [
    box(0, 0, area.halfX + 14, ROAD_HALF_UNITS, 0, {rgb: ROAD_RGB}), box(0, 0, ROAD_HALF_UNITS, area.halfY + 6, 0, {rgb: ROAD_RGB}),
    ...[-1, 1].flatMap(side => [
        ...[-1, 1].flatMap(end => [box(side * (ROAD_HALF_UNITS + 26), end * ROAD_HALF_UNITS, 26, 0.2, 0, {rgb: KERB_RGB}), box(end * ROAD_HALF_UNITS, side * (ROAD_HALF_UNITS + 14), 0.2, 14, 0, {rgb: KERB_RGB})]),
        ...scattered(7, index => [box(side * (13 + index * 4), 0, 1, 0.2, 0, {rgb: LANE_RGB})]),
        ...scattered(3, index => [box(0, side * (12 + index * 4), 0.2, 1, 0, {rgb: LANE_RGB})]),
        ...scattered(5, index => [box(side * 8, (index - 2) * 2, 1.33, 0.5, 0, {rgb: PAINT_RGB}), box((index - 2) * 2, side * 8, 0.5, 1.33, 0, {rgb: PAINT_RGB})]),
    ]),
    ...[[-16, 3], [3, 15]].flatMap(([x, y]) => [disc(x, y, 1, {rgb: Color.hex("#34383b")}), disc(x, y, 0.7, {rgb: Color.hex("#5d6266"), stripes: {periodUnits: 0.67, light: 0.7}})]),
    ...scattered(5, () => [stain(...anywhere(area, random), random.between(1.2, 2), Color.hex("#17191b"), 0.4)]),
    ...scattered(5, () => crackFrom(random, ...anywhere(area, random), 4, 1.1, Color.hex("#44484b"))),
];

const dressDepot: GroundDresser = (area, random) => [
    ...[-3.67, 3.67].flatMap(y => [box(0, y, area.halfX, 0.2, 0, {rgb: Color.hex("#85763f")})]),
    ...[-30, 30].flatMap(x => scattered(4, index => [line([x - 3 + index * 2 - 0.8, 1.6], [x - 3 + index * 2 + 0.8, -1.6], 0.3, {rgb: Color.hex("#85763f")})])),
    ...[-18, 18].flatMap(x => [box(x, 0, 1.33, 1.33, 0, {rgb: Color.hex("#232c31")}), box(x, 0, 1, 1, 0, {rgb: Color.hex("#5d6a72"), stripes: {periodUnits: 0.67, light: 0.45}})]),
    ...[[-8, 14], [8, -14], [28, 13], [-28, -13]].flatMap(([x, y]) => [line([x - 1.5, y], [x + 1.3, y], 0.2, {rgb: Color.hex("#66747b")}), line([x + 1.5, y], [x + 0.5, y - 1], 0.2, {rgb: Color.hex("#66747b")}), line([x + 1.5, y], [x + 0.5, y + 1], 0.2, {rgb: Color.hex("#66747b")})]),
    ...scattered(7, () => [stain(...anywhere(area, random), random.between(1.2, 2.4), Color.hex("#14181b"), 0.45)]),
];

const dressFortress: GroundDresser = (area, random) => [
    disc(0, 0, 5.3, {rgb: Color.hex("#4c5862")}), disc(0, 0, 4.7, {rgb: Color.hex("#6b7883")}), disc(0, 0, 3.3, {rgb: Color.hex("#4c5862")}), disc(0, 0, 2.9, {rgb: Color.hex("#62707b")}),
    ...scattered(4, index => {
        const reachX = [4.6, 0, 3.2, 3.2][index], reachY = [0, 4.6, 3.2, -3.2][index];
        return [line([-reachX, -reachY], [reachX, reachY], 0, {rgb: Color.hex("#4c5862")})];
    }),
    ...scattered(11, () => {
        const [x, y] = anywhere(area, random), radius = random.between(1.4, 3);
        return [blob(random, x, y, radius, 9, 0.3, {rgb: Color.hex("#8d9ca8")}), blob(random, x, y - 0.2, radius * 0.7, 8, 0.3, {rgb: Color.hex("#a9b7c2")})];
    }),
    ...scattered(5, () => crackFrom(random, ...anywhere(area, random), 3, 1, Color.hex("#444f58"))),
];

const dressRuins: GroundDresser = (area, random) => [
    ...scattered(9, () => {
        const [x, y] = anywhere(area, random);
        return [box(x, y, random.between(1.2, 1.9), random.between(0.9, 1.4), 0, {rgb: Color.hex("#a98b5c"), relief: 0.12})];
    }),
    ...[-18, -6, 6, 18].flatMap(x => [disc(x, 0, 2, {rgb: Color.hex("#7d6340")}), disc(x, 0, 1.6, {rgb: Color.hex("#a78a5b")}), disc(x, 0, 0.9, {rgb: Color.hex("#6d8078")})]),
    ...scattered(14, () => {
        const [x, y] = anywhere(area, random);
        return [box(x, y, 0.33, 0.2, 0, {rgb: Color.hex("#7d6340")}), box(x, y - 0.2, 0.2, 0.2, 0, {rgb: Color.hex("#b79a68")})];
    }),
];

const dressBunkers: GroundDresser = (area, random) => [
    ...[-2.8, 2.8].flatMap(y => scattered(32, index => [blob(random, (index - 15.5) * 2.7, y + random.between(-0.4, 0.4), 2.1, 7, 0.3, {rgb: Color.hex("#5a5039")})])),
    ...[-2.8, 2.8].flatMap(y => scattered(20, index => [box((index - 9.5) * 4 + random.between(-0.8, 0.8), y + random.between(-0.6, 0.6), random.between(0.6, 1.4), 0.1, 0, {rgb: Color.hex("#4b432f")})])),
    ...scattered(5, () => crater(random, ...anywhere(area, random), random.between(1.1, 1.7), Color.hex("#5a4d36"))),
    ...scattered(16, () => [box(...anywhere(area, random), 0.2, 0.2, 0, {rgb: random.next() < 0.5 ? Color.hex("#b9b27a") : Color.hex("#9fabb1")})]),
];

const dressTrenches: GroundDresser = (area, random) => [
    ...scattered(6, () => crater(random, ...anywhere(area, random), random.between(1.1, 2), Color.hex("#4a3e33"))),
    ...scattered(7, () => {
        const [x, y] = anywhere(area, random), radius = random.between(1.3, 2.3);
        const water = blob(random, x, y, radius * 1.15, 9, 0.35, {rgb: Color.hex("#3f4a4f")});
        return [{...water, rgb: Color.hex("#3b322a"), shape: {...water.shape, round: 0.4}} as ArtPart, water, box(x - radius * 0.2, y - radius * 0.3, radius * 0.3, 0.1, 0, {rgb: Color.hex("#5c6b72")}), box(x + radius * 0.2, y + radius * 0.2, radius * 0.2, 0.1, 0, {rgb: Color.hex("#5c6b72")})];
    }),
    ...[[-20, -14], [21, 12], [-32, 2], [32, -2]].flatMap(([x, y]) => scattered(5, index => [box(x + (index - 2) * 1.33, y, 0.5, 1.33, 0, {rgb: Color.hex("#65553f"), tone: index % 2 === 0 ? 1 : 0.88})])),
];

export const GROUND_DRESSERS: Readonly<Record<ArenaTheme, GroundDresser>> = {
    town: dressTown,
    depot: dressDepot,
    fortress: dressFortress,
    ruins: dressRuins,
    bunkers: dressBunkers,
    trenches: dressTrenches,
};

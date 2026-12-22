import {brighter, paint} from "../color";
import {Placement, Prop, ShadowCasting} from "../prop";
import {masonry} from "../props/citadel";
import {keep, roundTower, spire, stairway} from "../props/fortress";
import {Random} from "../random";
import {cylinder, sphere} from "../shapes";
import {glowing, MATTE, plain, SATIN} from "../surface";
import {lavaField} from "./lavaField";

const DEGREES = Math.PI / 180;
const STONE = paint(0x8e7a90), DARK_STONE = paint(0x6a586a), SLATE = paint(0x8e3046), IRON = paint(0x1c1518);
const EMBER = paint(0xff7a28);
const EMBERS = 12;
const WINDOW_GLOW = 1.6;
const BOWL = {flame: 0.42, glow: 4, radius: 0.65, halfY: 0.25, round: 0.08, drop: 0.45};
const INNER_KEEP = {share: 0.52, lift: 2.4};
const CENTER_TOWER = {share: 0.3, lift: 1.2};
const CORNER_TOWER = {share: 0.27, lift: 1};
const STAIR = {halfLength: 3, halfY: 1.7, halfWidth: 1.1, steps: 9, out: 2.8, drop: 2.1};
const SPIRE = {share: 1.15, sink: 0.2, tone: 1.1};
const WALL_HALF_Y = 1.9;
const EMBER_SIZE = {least: 0.03, most: 0.06};
const EMBER_GLOW = {least: 20, most: 50};
const SEED = {castle: 5, outpost: 20, wall: 9, inner: 2, center: 3, corner: 4};
const FOOT_Y = -8;
const WALL_HALF_WIDTH = 0.75;
const TURN = 360;

const CASTLES = [
    {x: -19.6, z: -3.6, yaw: 14, half: 4.4, topY: -1.4},
    {x: 20.2, z: 4.2, yaw: -18, half: 4.1, topY: -1.8},
];
const OUTPOSTS = [
    {x: -25.8, z: 11, radius: 1.7, topY: -3, castle: 0}, {x: -15.6, z: -12.6, radius: 1.6, topY: -2.8, castle: 0},
    {x: 25.8, z: -10.6, radius: 1.7, topY: -3, castle: 1}, {x: 15.8, z: 11.6, radius: 1.5, topY: -3.6, castle: 1},
];
export const BRAZIERS: readonly Placement[] = [{x: -15.6, y: -3.6, z: 2.2}, {x: -23.4, y: -3.6, z: 4.2}, {x: 15.8, y: -3.8, z: 0.4}, {x: 21.4, y: -3.6, z: 11}];

export function emberCitadelProps(): Prop[] {
    return [
        ...lavaField(),
        ...CASTLES.flatMap(castle),
        ...OUTPOSTS.flatMap(({x, z, radius, topY, castle: home}, index) => [...tower(x, z, radius, topY, index + SEED.outpost), wallBetween(CASTLES[home], {x, z}, index)]),
        ...BRAZIERS.flatMap(at => [
            new Prop(sphere(BOWL.flame), glowing(EMBER, BOWL.glow), {...at, shadow: ShadowCasting.None}),
            new Prop(cylinder(BOWL.radius, BOWL.halfY, BOWL.round), plain(IRON, MATTE), {...at, y: at.y - BOWL.drop, shadow: ShadowCasting.None}),
        ]),
        ...embers(),
    ];
}

function castle({x, z, yaw, half, topY}: (typeof CASTLES)[number], index: number): Prop[] {
    const cosine = Math.cos(yaw * DEGREES), sine = Math.sin(yaw * DEGREES);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([across, along]) => ({x: x + half * (cosine * across + sine * along), z: z + half * (cosine * along - sine * across)}));
    const halfY = (topY - FOOT_Y) / 2, innerTopY = topY + INNER_KEEP.lift, innerHalf = half * INNER_KEEP.share;
    return [
        new Prop(keep(half, halfY, half), masonry(DARK_STONE, index * SEED.castle + 1, WINDOW_GLOW), {x, y: topY - halfY, z, yaw}),
        new Prop(keep(innerHalf, INNER_KEEP.lift, innerHalf), masonry(STONE, index * SEED.castle + SEED.inner, WINDOW_GLOW), {x, y: innerTopY - INNER_KEEP.lift, z, yaw}),
        ...tower(x, z, half * CENTER_TOWER.share, innerTopY + CENTER_TOWER.lift, index * SEED.castle + SEED.center),
        ...corners.flatMap((corner, turn) => tower(corner.x, corner.z, half * CORNER_TOWER.share, topY + CORNER_TOWER.lift, index * SEED.castle + turn + SEED.corner)),
        new Prop(stairway(STAIR.halfLength, STAIR.halfY, STAIR.halfWidth, STAIR.steps), masonry(STONE, index, 0), {x: x + sine * (half + STAIR.out), y: topY - STAIR.drop, z: z + cosine * (half + STAIR.out), yaw: yaw + TURN / 4}),
    ];
}

function tower(x: number, z: number, radius: number, topY: number, seed: number): Prop[] {
    const halfY = (topY - FOOT_Y) / 2, spireHalf = radius * SPIRE.share;
    return [
        new Prop(roundTower(radius, halfY), masonry(STONE, seed, WINDOW_GLOW), {x, y: topY - halfY, z}),
        new Prop(spire(radius, spireHalf), plain(brighter(SLATE, SPIRE.tone), SATIN), {x, y: topY + spireHalf - SPIRE.sink, z}),
    ];
}

function wallBetween(from: {x: number; z: number}, to: {x: number; z: number}, index: number): Prop {
    const dx = to.x - from.x, dz = to.z - from.z;
    return new Prop(keep(Math.hypot(dx, dz) / 2, WALL_HALF_Y, WALL_HALF_WIDTH), masonry(DARK_STONE, index * SEED.wall, 0), {
        x: (from.x + to.x) / 2, y: FOOT_Y + WALL_HALF_Y, z: (from.z + to.z) / 2, yaw: Math.atan2(-dz, dx) / DEGREES,
    });
}

function embers(): Prop[] {
    const random = new Random(5150);
    return Array.from({length: EMBERS}, () => {
        const side = random.next() < 0.5 ? -1 : 1;
        return new Prop(sphere(random.between(EMBER_SIZE.least, EMBER_SIZE.most)), glowing(EMBER, random.between(EMBER_GLOW.least, EMBER_GLOW.most)), {
            x: side * random.between(8, 27), y: random.between(-6, 8), z: random.between(-13, 11), shadow: ShadowCasting.None,
        });
    });
}

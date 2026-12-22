import {paint} from "../color";
import {Placement, Prop} from "../prop";
import {canopy, canopyPaint} from "../props/canopy";
import {plankBridge} from "../props/pavilion";
import {island, islandPaint} from "../props/skyIsland";
import {Random} from "../random";
import {MATTE, plain} from "../surface";
import {lantern, pavilion} from "./skyGardenDecor";

const ISLANDS = [
    {x: -17.4, y: -1.6, z: -3.4, radius: 6, depth: 5.5, path: 0.1},
    {x: -13.6, y: -4.6, z: 8.4, radius: 3.6, depth: 4, path: 0.3},
    {x: -25.6, y: -5, z: 7.6, radius: 3.2, depth: 4, path: 0.6},
    {x: 18, y: -2.2, z: 4.2, radius: 5.6, depth: 5.5, path: 0.85},
    {x: 14.4, y: -5, z: -8.4, radius: 3.8, depth: 4.4, path: 0.45},
    {x: 25.4, y: -3.6, z: -7.4, radius: 3.4, depth: 4, path: 0.2},
    {x: 9.6, y: -10, z: 10.4, radius: 2.4, depth: 3, path: 0.5},
];
type Ground = (typeof ISLANDS)[number];
const PLANK = paint(0xc98f6a);
const JADE = paint(0x1f8a6a), MINT = paint(0x74cfa0), BLOSSOM = paint(0xb05a92), BLUSH = paint(0xf0a6c4);
const BRIDGES = [{from: 0, to: 1}, {from: 0, to: 2}, {from: 3, to: 4}, {from: 3, to: 5}];
const BRIDGE = {landing: 0.8, farLift: 0.3, sag: 0.5, lift: 0.4};
const TREE = {least: 0.55, most: 1.35, spacing: 0.75, lanternGap: 0.6, lift: 0.75, seed: 1.9, blossomEvery: 4};
const PAVILION_GROUND = {radius: 5, clearing: 3.2};
const ISLAND_SEED = 3.7;
const FOREST_SEED = 700;
const FOREST_STRIDE = 31;
const TREE_TRIES = 34;
const TREE_RING = 0.8;

export const LANTERNS: readonly Placement[] = [
    {x: -14.4, y: 3, z: -1}, {x: -19.8, y: 3, z: -7.2}, {x: -13, y: -1.4, z: 9.4}, {x: 15.4, y: 2.4, z: 6.4}, {x: 20.8, y: 2.4, z: 2.2}, {x: 14.8, y: -1.6, z: -7}, {x: 25, y: -0.6, z: -6.2},
];
const PAVILIONS: readonly Placement[] = [{x: -17.8, y: 1.4, z: -3.8, yaw: 12}, {x: 18.4, y: 0.8, z: 4, yaw: 40}];

export function skyGardenProps(): Prop[] {
    return [
        ...ISLANDS.map(({x, y, z, radius, depth, path}, index) => new Prop(island(radius, depth, index * ISLAND_SEED + 1), islandPaint(index * ISLAND_SEED, path), {x, y, z})),
        ...ISLANDS.flatMap((ground, index) => trees(ground, index)),
        ...BRIDGES.map(({from, to}) => bridgeBetween(ISLANDS[from], ISLANDS[to])),
        ...LANTERNS.flatMap(lantern),
        ...PAVILIONS.flatMap(pavilion),
    ];
}

function bridgeBetween(from: Ground, to: Ground): Prop {
    const dx = to.x - from.x, dz = to.z - from.z, flat = Math.hypot(dx, dz);
    const start = from.radius * BRIDGE.landing, end = flat - to.radius * BRIDGE.landing;
    const startY = from.y + from.depth * 0.5, endY = to.y + to.depth * 0.5 + BRIDGE.farLift, middle = (start + end) / 2 / flat;
    return new Prop(plankBridge(Math.hypot(end - start, endY - startY) / 2, BRIDGE.sag), plain(PLANK, MATTE), {
        x: from.x + dx * middle, y: (startY + endY) / 2 + BRIDGE.lift, z: from.z + dz * middle,
        yaw: Math.atan2(-dz, dx) * 180 / Math.PI, roll: Math.atan2(endY - startY, end - start) * 180 / Math.PI,
    });
}

function trees(ground: Ground, index: number): Prop[] {
    const random = new Random(FOREST_SEED + index * FOREST_STRIDE), grown: {x: number; z: number; size: number}[] = [];
    for (let attempt = 0; attempt < TREE_TRIES; attempt++) {
        const angle = random.between(0, 2 * Math.PI), away = Math.sqrt(random.next()) * ground.radius * TREE_RING, size = random.between(TREE.least, TREE.most);
        const x = Math.cos(angle) * away, z = Math.sin(angle) * away;
        const isPavilionGround = ground.radius > PAVILION_GROUND.radius && away < PAVILION_GROUND.clearing;
        const isCrowded = grown.some(tree => Math.hypot(tree.x - x, tree.z - z) < (tree.size + size) * TREE.spacing);
        const isByLantern = LANTERNS.some(light => Math.hypot(light.x - ground.x - x, light.z - ground.z - z) < size + TREE.lanternGap);
        if (!isPavilionGround && !isCrowded && !isByLantern) grown.push({x, z, size});
    }
    return grown.map(({x, z, size}, tree) => {
        const isBlossom = (tree + index) % TREE.blossomEvery === 0;
        const top = ground.y + ground.depth * 0.5 + size * TREE.lift;
        return new Prop(canopy(size, tree * TREE.seed + index), canopyPaint(isBlossom ? BLOSSOM : JADE, isBlossom ? BLUSH : MINT, tree), {x: ground.x + x, y: top, z: ground.z + z});
    });
}

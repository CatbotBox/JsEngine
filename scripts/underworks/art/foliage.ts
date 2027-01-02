import type {Random} from "../../../src/engine/math";
import type {Color, HexColorText} from "../../../src/engine/rendering";
import {hashed} from "../../swarm/art/noise";
import {Paper, rgbOf} from "./paper";

const LIGHT_X = -0.45;
const LIGHT_Y = -0.85;
const LEAF_PX = 3;
const LEAF_ROW_PX = 2;
const LEAF_ROUGHNESS = 0.55;
const EDGE_ROUGHNESS = 0.16;
const MIDDLE_TONE = 0.46;
const LIGHT_SHARE = 0.42;

export type FoliageColors = readonly [darkest: HexColorText, dark: HexColorText, base: HexColorText, light: HexColorText, lightest: HexColorText];

export interface LeafBall {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
}

export const OAK_LEAVES: FoliageColors = ["#25543a", "#33733f", "#4b9447", "#71b350", "#9bd062"];
export const DEEP_LEAVES: FoliageColors = ["#1c4738", "#27603f", "#367a48", "#519552", "#78b15c"];
export const LIME_LEAVES: FoliageColors = ["#4a7332", "#6b9638", "#8fb843", "#b2d357", "#d6ea7c"];
export const AMBER_LEAVES: FoliageColors = ["#8a4a26", "#b8682b", "#dd8f35", "#f2b54c", "#fbd879"];
export const PINE_LEAVES: FoliageColors = ["#1d4a47", "#2a6356", "#3c7f65", "#5d9d73", "#8abb82"];
export const ROSE_LEAVES: FoliageColors = ["#8c3f5f", "#b95a79", "#dc7f98", "#f2a8b4", "#ffd0d2"];

export function paintLeaves(paper: Paper, balls: readonly LeafBall[], colors: FoliageColors, seed: number): void {
    const tones: readonly Color[] = colors.map(rgbOf);
    balls.forEach(({x: centreX, y: centreY, radius}, ball) => {
        const reach = Math.ceil(radius * (1 + EDGE_ROUGHNESS));
        for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
            const leafX = Math.floor((x + (Math.floor(y / LEAF_ROW_PX) & 1)) / LEAF_PX), leafY = Math.floor(y / LEAF_ROW_PX), roughness = hashed(leafX, leafY, seed + ball);
            const distance = Math.hypot(x, y) / radius;
            if (distance > 1 - EDGE_ROUGHNESS + roughness * 2 * EDGE_ROUGHNESS) continue;
            const light = (x / radius * LIGHT_X + y / radius * LIGHT_Y) * LIGHT_SHARE + MIDDLE_TONE + (roughness - 0.5) * LEAF_ROUGHNESS * 0.6 - (distance > 0.86 && y > 0 ? 0.22 : 0);
            paper.put(centreX + x, centreY + y, tones[Math.max(0, Math.min(tones.length - 1, Math.floor(light * tones.length)))]);
        }
    });
}

export function crownBalls(random: Random, centreX: number, centreY: number, radiusX: number, radiusY: number, count: number, ballRadius: number): LeafBall[] {
    const balls: LeafBall[] = [{x: centreX, y: centreY, radius: Math.min(radiusX, radiusY) * 0.86}];
    for (let index = 0; index < count; index++) {
        const angle = (index + random.next() * 0.6) / count * 2 * Math.PI, reach = random.between(0.62, 0.8);
        balls.push({x: Math.round(centreX + Math.cos(angle) * radiusX * reach), y: Math.round(centreY + Math.sin(angle) * radiusY * reach), radius: ballRadius * random.between(0.8, 1.15)});
    }
    for (let index = 0; index < count / 2; index++) balls.push({x: Math.round(centreX + random.between(-0.45, 0.45) * radiusX), y: Math.round(centreY + random.between(-0.5, 0.35) * radiusY), radius: ballRadius * random.between(0.75, 1)});
    return balls.sort((a, b) => a.y - b.y || a.x - b.x);
}

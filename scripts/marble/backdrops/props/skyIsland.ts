import {Color, paint} from "../color";
import {fractalNoise, noise, smoothstep} from "../noise";
import {length2, Shape, shape, smoothUnion} from "../shapes";
import {Material, MATTE} from "../surface";

const ISLAND_STEP = 0.55;
const COAST_ROUGHNESS = 0.42;
const HILL = 0.12;
const EDGE_BLEND = 0.4;
const REACH = 1.35;
const HILL_LIFT = 0.3;
const TAPER = {length: 1.4, power: 3};
const COAST_FREQUENCY = 1.5;
const DETAIL_OCTAVES = 3;
const CRAG = {across: 0.9, up: 0.35, wall: 0.32, top: 0.25};
const STRATA = {across: 0.4, up: 2.6};
const GRASS_EDGE = {from: 0.35, to: 0.65, raggedness: 0.3, frequency: 1.7};
const PATCH = {frequency: 0.7, contrast: 4};
const PATH_SHAPE = {bend: 0.7, frequency: 0.7, inner: 0.32, outer: 0.45, cover: 0.8};
const TWO_PI = 2 * Math.PI;
const ROCK_LIGHT = paint(0x9a7fae), ROCK_DARK = paint(0x3f2b5c);
const GRASS = paint(0x2f9c74), GRASS_DEEP = paint(0x1a6a5c), GRASS_SUN = paint(0x7cc487);
const PATH = paint(0xcbb2b8);

export function island(radius: number, depth: number, seed: number): Shape {
    const reach = radius * REACH, crown = radius * HILL + HILL_LIFT;
    return shape(reach, depth, reach, (x, y, z) => {
        const away = length2(x, z), low = Math.max(0, Math.min(1, (depth * 0.5 - y) / (depth * TAPER.length)));
        const coast = radius * (1 + COAST_ROUGHNESS * (fractalNoise(x / radius * COAST_FREQUENCY + seed, seed, z / radius * COAST_FREQUENCY, DETAIL_OCTAVES) - 0.5) * 2);
        const crag = fractalNoise(x * CRAG.across + seed, y * CRAG.up, z * CRAG.across, DETAIL_OCTAVES) - 0.5;
        const wall = away - coast * (1 - Math.pow(low, TAPER.power)) + crag * radius * CRAG.wall;
        const top = y - depth * 0.5 - crown * (1 - Math.min(1, (away / radius) ** 2)) - CRAG.top * crag;
        return -smoothUnion(-wall, -top, EDGE_BLEND);
    }, ISLAND_STEP);
}

export function islandPaint(seed: number, pathTurns: number): Material {
    return surface => {
        const strata = noise(surface.x * STRATA.across, surface.y * STRATA.up + seed, surface.z * STRATA.across);
        surface.setColor(ROCK_DARK);
        surface.blend(ROCK_LIGHT, strata);
        surface.setFinish(MATTE);
        const grassy = smoothstep(GRASS_EDGE.from, GRASS_EDGE.to, surface.normalY + GRASS_EDGE.raggedness * (noise(surface.x * GRASS_EDGE.frequency, seed, surface.z * GRASS_EDGE.frequency) - 0.5));
        const patch = fractalNoise(surface.x * PATCH.frequency + seed, 0, surface.z * PATCH.frequency, DETAIL_OCTAVES);
        const green: Color = patch > 0.5 ? GRASS_SUN : GRASS_DEEP;
        surface.blend(GRASS, grassy);
        surface.blend(green, grassy * Math.min(1, Math.abs(patch - 0.5) * PATCH.contrast));
        const bend = Math.sin(pathTurns * TWO_PI), run = Math.cos(pathTurns * TWO_PI);
        const across = Math.abs(surface.x * bend + surface.z * run + PATH_SHAPE.bend * Math.sin(surface.x * PATH_SHAPE.frequency + seed));
        surface.blend(PATH, grassy * (1 - smoothstep(PATH_SHAPE.inner, PATH_SHAPE.outer, across)) * PATH_SHAPE.cover);
    };
}

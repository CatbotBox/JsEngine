import {Color} from "../color";
import {noise, smoothstep} from "../noise";
import {length3, Shape, shape} from "../shapes";
import {Material, MATTE} from "../surface";

const CANOPY_STEP = 0.6;
const CANOPY_PUFFS = 6;
const CROWN = {lift: 0.35, size: 0.6};
const PUFF = {turn: 2.4, away: 0.5, sway: 0.12, swayFrequency: 3, size: 0.46};
const REACH = 1.15;
const LEAVES = {depth: 0.22, frequency: 3.2};
const CLUSTER = {frequency: 3, share: 0.6, from: 0.35, to: 0.8};

export function canopy(radius: number, seed: number): Shape {
    const puffs = Array.from({length: CANOPY_PUFFS}, (_, index) => {
        const angle = index * PUFF.turn + seed, away = index === 0 ? 0 : PUFF.away * radius;
        return {x: Math.cos(angle) * away, y: (index === 0 ? CROWN.lift : PUFF.sway * Math.sin(angle * PUFF.swayFrequency)) * radius, z: Math.sin(angle) * away, size: radius * (index === 0 ? CROWN.size : PUFF.size)};
    });
    return shape(radius * REACH, radius, radius * REACH, (x, y, z) => {
        const joined = puffs.reduce((least, puff) => Math.min(least, length3(x - puff.x, y - puff.y, z - puff.z) - puff.size), Infinity);
        return joined - LEAVES.depth * radius * (noise(x * LEAVES.frequency / radius + seed, y * LEAVES.frequency / radius, z * LEAVES.frequency / radius) - 0.5);
    }, CANOPY_STEP);
}

export function canopyPaint(leaf: Color, sunlit: Color, seed: number): Material {
    return surface => {
        const cluster = noise(surface.x * CLUSTER.frequency + seed, surface.y * CLUSTER.frequency, surface.z * CLUSTER.frequency);
        surface.setColor(leaf);
        surface.blend(sunlit, smoothstep(CLUSTER.from, CLUSTER.to, cluster * CLUSTER.share + surface.normalY * (1 - CLUSTER.share)));
        surface.setFinish(MATTE);
    };
}

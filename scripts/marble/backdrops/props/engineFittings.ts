import {paint} from "../color";
import {Placement, Prop, ShadowCasting} from "../prop";
import {cylinder, cylinderDistance, length2, length3, shape, sphere, torusDistance} from "../shapes";
import {BRUSHED_METAL, glowing, LACQUER, Material, plain, SATIN} from "../surface";

const TWO_PI = 2 * Math.PI;
const HALF_TURN = 0.5;
const DIAL_FACE = paint(0xd8cfae);
const DIAL_INK = paint(0x1b2224);
const BRASS = paint(0xb8893c);
const IRON = paint(0x101c20);
const LAMP_GLASS = paint(0xffa640);
const TICKS = {count: 12, inner: 0.62, outer: 0.8, half: 0.12, gapTurns: 0.25, gapHalf: 0.1};
const NEEDLE = {hub: 0.12, reach: 0.7, half: 0.018};
const DIAL = {radius: 1.02, halfY: 0.35, round: 0.1};
const BEZEL = {reach: 1.2, halfY: 0.5, flatten: 0.6, radius: 1.03, thickness: 0.15};
const CAGE = {reach: 1.35, height: 1.4, shell: 1.22, ribs: 6, wire: 0.07, hoopLift: 0.55, hoop: 1.09, step: 0.8};
const COLLAR = {drop: 0.75, radius: 1.3, half: 0.3, round: 0.05};

export function gauge(at: Placement, radius: number, needleTurns: number): Prop[] {
    const face: Material = surface => {
        const away = length2(surface.x, surface.z) / radius, angle = Math.atan2(surface.z, surface.x) / TWO_PI;
        surface.setColor(DIAL_FACE);
        surface.setFinish(LACQUER);
        const tick = Math.abs(angle * TICKS.count - Math.round(angle * TICKS.count));
        const swing = ((angle - needleTurns) % 1 + 1 + HALF_TURN) % 1 - HALF_TURN;
        if (away > TICKS.inner && away < TICKS.outer && tick < TICKS.half && Math.abs(angle - TICKS.gapTurns) > TICKS.gapHalf) surface.setColor(DIAL_INK);
        if (away < NEEDLE.hub || away < NEEDLE.reach && Math.abs(swing) * away < NEEDLE.half) surface.setColor(DIAL_INK);
    };
    return [
        new Prop(cylinder(radius * DIAL.radius, DIAL.halfY, DIAL.round), face, at),
        new Prop(shape(radius * BEZEL.reach, BEZEL.halfY, radius * BEZEL.reach, (x, y, z) => torusDistance(x, y * BEZEL.flatten, z, radius * BEZEL.radius, radius * BEZEL.thickness)), plain(BRASS, BRUSHED_METAL), at),
    ];
}

export function cagedLamp(at: Placement, radius: number, glow: number): Prop[] {
    const cage = shape(radius * CAGE.reach, radius * CAGE.height, radius * CAGE.reach, (x, y, z) => {
        const shell = radius * CAGE.shell, sector = TWO_PI / CAGE.ribs, angle = Math.atan2(z, x), turn = angle - Math.round(angle / sector) * sector;
        const ribs = length2(length3(x, y, z) - shell, length2(x, z) * Math.sin(turn)) - radius * CAGE.wire;
        const collar = cylinderDistance(x, y + radius * COLLAR.drop, z, radius * COLLAR.radius, radius * COLLAR.half, COLLAR.round);
        return Math.min(ribs, collar, torusDistance(x, y - radius * CAGE.hoopLift, z, radius * CAGE.hoop, radius * CAGE.wire));
    }, CAGE.step);
    return [
        new Prop(sphere(radius), glowing(LAMP_GLASS, glow), {...at, shadow: ShadowCasting.None}),
        new Prop(cage, plain(IRON, SATIN), {...at, shadow: ShadowCasting.None}),
    ];
}

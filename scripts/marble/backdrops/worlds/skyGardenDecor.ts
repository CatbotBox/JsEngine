import {Color, paint} from "../color";
import {Placement, Prop, ShadowCasting} from "../prop";
import {pavilionRoof, roofPaint} from "../props/pavilion";
import {box, cylinder, sphere} from "../shapes";
import {glowing, LACQUER, MATTE, plain, SATIN} from "../surface";

const LANTERN_COLOR = paint(0xffb45a), ROOF = paint(0xd07a4a), GOLD = paint(0xe0a850), TIMBER = paint(0x5a3a4a), STONE = paint(0xb9a5bd);
const LANTERN = {glow: 14, radius: 0.34, capRadius: 0.3, capHalfY: 0.07, capRound: 0.03, capLift: 0.36, postRadius: 0.08, postHalfY: 1, postRound: 0.02, postDrop: 1.3};
const PILLAR = {count: 6, radius: 0.16, halfY: 1.1, round: 0.04, ring: 1.7, up: 1.3};
const LOWER_ROOF = {radius: 2.5, halfY: 0.85, up: 3.1};
const UPPER_ROOF = {radius: 1.3, halfY: 0.6, up: 4.1};
const FINIAL = {radius: 0.24, up: 4.8};
const HEARTH = {half: 0.9, halfY: 0.05, round: 0.02, glow: 2, up: 0.5};
const STEP = {halfY: 0.18, round: 0.06, outer: 2.7, inner: 2.2, rise: 0.25};

export function lantern(at: Placement): Prop[] {
    return [
        new Prop(sphere(LANTERN.radius), glowing(LANTERN_COLOR, LANTERN.glow), {...at, shadow: ShadowCasting.None}),
        new Prop(cylinder(LANTERN.capRadius, LANTERN.capHalfY, LANTERN.capRound), plain(TIMBER, SATIN), {...at, y: at.y + LANTERN.capLift, shadow: ShadowCasting.None}),
        new Prop(cylinder(LANTERN.postRadius, LANTERN.postHalfY, LANTERN.postRound), plain(TIMBER, SATIN), {...at, y: at.y - LANTERN.postDrop}),
    ];
}

export function pavilion(at: Placement): Prop[] {
    const pillars = Array.from({length: PILLAR.count}, (_, index) => {
        const angle = (index + 1 / 2) / PILLAR.count * 2 * Math.PI + (at.yaw ?? 0);
        return new Prop(cylinder(PILLAR.radius, PILLAR.halfY, PILLAR.round), plain(TIMBER, SATIN), {x: at.x + Math.cos(angle) * PILLAR.ring, y: at.y + PILLAR.up, z: at.z + Math.sin(angle) * PILLAR.ring});
    });
    const step = (radius: number, y: number, color: Color): Prop => new Prop(cylinder(radius, STEP.halfY, STEP.round), plain(color, MATTE), {...at, y: at.y + y});
    return [
        new Prop(pavilionRoof(LOWER_ROOF.radius, LOWER_ROOF.halfY), roofPaint(ROOF, GOLD), {...at, y: at.y + LOWER_ROOF.up}),
        new Prop(pavilionRoof(UPPER_ROOF.radius, UPPER_ROOF.halfY), roofPaint(ROOF, GOLD), {...at, y: at.y + UPPER_ROOF.up}),
        new Prop(sphere(FINIAL.radius), plain(GOLD, LACQUER), {...at, y: at.y + FINIAL.up}),
        new Prop(box(HEARTH.half, HEARTH.halfY, HEARTH.half, HEARTH.round), glowing(LANTERN_COLOR, HEARTH.glow), {...at, y: at.y + HEARTH.up, shadow: ShadowCasting.None}),
        step(STEP.outer, 0, STONE), step(STEP.inner, STEP.rise, STONE), ...pillars,
    ];
}

import {cylinderDistance, length2, Shape, shape, slabDistance, torusDistance} from "../shapes";

const GEAR = {rimInner: 0.76, rimMiddle: 0.84, rimHalf: 0.045, rimHeight: 1.25, hub: 0.3, hubHeight: 1.7, hubClearance: 1.25, spokeHalf: 0.1, spokeFlare: 0.05, cap: 0.45, capLift: 0.3, boltRing: 0.74, boltLift: 0.16};
const GEAR_ROUNDS = {hub: 0.15, cap: 0.12, bolt: 0.05};
const FLANGE = {radius: 1.42, half: 0.24, round: 0.07, boltRing: 1.22, bolt: 0.1, boltReach: 0.42};
const GRATE = {halfY: 0.22, frameWidth: 2.5, frameHeight: 1.4, reachHeight: 1.5, crossBarEvery: 3};
const GRATE_STEP = 0.9;
const VALVE = {rim: 0.13, spoke: 0.7, hub: 0.24, hubHeight: 0.3, reachHeight: 0.5, round: 0.05};
const TWO_PI = 2 * Math.PI;
const TOOTH_DEPTH = 0.75;
const TOOTH_SHARPNESS = 2.2;
const GEAR_ROUND = 0.1;
const GEAR_STEP = 0.65;
const BOLT_RADIUS = 0.2;
const PIPE_BOLTS = 8;
const SEAM_HALF = 0.05;
const PIPE_STEP = 0.9;

export interface GearCut {
    readonly radius: number;
    readonly teeth: number;
    readonly spokes: number;
    readonly halfY: number;
}

export function gear({radius, teeth, spokes, halfY}: GearCut): Shape {
    const reach = radius + TOOTH_DEPTH;
    const rimInner = radius * GEAR.rimInner, hubRadius = radius * GEAR.hub, hubHalfY = halfY * GEAR.hubHeight, spokeHalf = radius * GEAR.spokeHalf;
    return shape(reach, hubHalfY + GEAR.capLift, reach, (x, y, z) => {
        const away = length2(x, z), angle = Math.atan2(z, x);
        const wave = Math.max(-1, Math.min(1, Math.cos(angle * teeth) * TOOTH_SHARPNESS));
        const teethDistance = away - radius - TOOTH_DEPTH * wave / 2 - TOOTH_DEPTH / 2;
        const sector = TWO_PI / spokes, turn = angle - Math.round(angle / sector) * sector;
        const window = Math.max(away - rimInner, hubRadius * GEAR.hubClearance - away, spokeHalf + GEAR.spokeFlare * away - away * Math.abs(Math.sin(turn)));
        const wheel = slabDistance(Math.max(teethDistance, -window), y, halfY, GEAR_ROUND);
        const rim = Math.max(Math.abs(away - radius * GEAR.rimMiddle) - radius * GEAR.rimHalf, Math.abs(y) - halfY * GEAR.rimHeight);
        const hub = cylinderDistance(x, y, z, hubRadius, hubHalfY, GEAR_ROUNDS.hub);
        const cap = cylinderDistance(x, y, z, hubRadius * GEAR.cap, hubHalfY + GEAR.capLift, GEAR_ROUNDS.cap);
        const boltTurn = angle - Math.round(angle / sector) * sector;
        const bolts = cylinderDistance(away * Math.cos(boltTurn) - hubRadius * GEAR.boltRing, y, away * Math.sin(boltTurn), BOLT_RADIUS, hubHalfY + GEAR.boltLift, GEAR_ROUNDS.bolt);
        return Math.min(wheel, rim, hub, cap, bolts);
    }, GEAR_STEP);
}

export function pipe(halfLength: number, radius: number, flangeSpacing: number): Shape {
    const flangeRadius = radius * FLANGE.radius;
    return shape(halfLength, flangeRadius, flangeRadius, (x, y, z) => {
        const away = length2(y, z);
        const nearest = Math.round(x / flangeSpacing) * flangeSpacing, along = Math.abs(x - nearest);
        const flange = slabDistance(away - flangeRadius, along, FLANGE.half, FLANGE.round);
        const sector = TWO_PI / PIPE_BOLTS, angle = Math.atan2(z, y), turn = angle - Math.round(angle / sector) * sector;
        const bolt = Math.max(length2(away * Math.cos(turn) - radius * FLANGE.boltRing, away * Math.sin(turn)) - radius * FLANGE.bolt, along - FLANGE.boltReach);
        return Math.max(Math.min(away - radius, Math.max(flange, SEAM_HALF - along), bolt), Math.abs(x) - halfLength);
    }, PIPE_STEP);
}

export function elbow(bendRadius: number, radius: number): Shape {
    const reach = bendRadius + radius * FLANGE.radius;
    return shape(reach, radius * FLANGE.radius, reach, (x, y, z) => {
        const outside = Math.max(-x, -z);
        const bend = Math.max(torusDistance(x, y, z, bendRadius, radius), outside);
        const firstCollar = slabDistance(length2(x - bendRadius, y) - radius * FLANGE.radius, z, FLANGE.half, FLANGE.round);
        const secondCollar = slabDistance(length2(z - bendRadius, y) - radius * FLANGE.radius, x, FLANGE.half, FLANGE.round);
        return Math.min(bend, firstCollar, secondCollar);
    });
}

export function grating(halfX: number, halfZ: number, pitch: number, barHalf: number): Shape {
    const halfY = GRATE.halfY, frameHalf = barHalf * GRATE.frameWidth, crossPitch = pitch * GRATE.crossBarEvery;
    return shape(halfX, halfY * GRATE.reachHeight, halfZ, (x, y, z) => {
        const barX = Math.abs(x - Math.round(x / pitch) * pitch) - barHalf;
        const barZ = Math.abs(z - Math.round(z / crossPitch) * crossPitch) - barHalf;
        const bars = Math.max(Math.min(barX, barZ), Math.abs(y) - halfY);
        const frame = Math.max(Math.min(halfX - frameHalf - Math.abs(x), halfZ - frameHalf - Math.abs(z)), Math.abs(y) - halfY * GRATE.frameHeight);
        return Math.max(Math.min(bars, frame), Math.abs(x) - halfX, Math.abs(z) - halfZ);
    }, GRATE_STEP);
}

export function valveWheel(radius: number, spokes: number): Shape {
    const thickness = radius * VALVE.rim;
    return shape(radius + thickness, radius * VALVE.reachHeight, radius + thickness, (x, y, z) => {
        const away = length2(x, z), sector = TWO_PI / spokes, angle = Math.atan2(z, x), turn = angle - Math.round(angle / sector) * sector;
        const spoke = Math.max(length2(away * Math.sin(turn), y) - thickness * VALVE.spoke, away - radius);
        return Math.min(torusDistance(x, y, z, radius, thickness), spoke, cylinderDistance(x, y, z, radius * VALVE.hub, radius * VALVE.hubHeight, VALVE.round));
    });
}

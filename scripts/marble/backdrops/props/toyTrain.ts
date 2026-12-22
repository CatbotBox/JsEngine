import {Color, paint} from "../color";
import {box, cylinder, cylinderDistance, Shape, shape} from "../shapes";
import {Material, LACQUER, plain} from "../surface";
import {Placement, Prop} from "../prop";

const CREAM = paint(0xd8c49a);
const COAL = paint(0x2b2d3a);
const BRASS = paint(0xd9a040);
const WHEEL = {halfY: 0.22, round: 0.1, hubRadius: 0.3, hubHalfY: 0.3, hubRound: 0.08};
const AXLES = [-2.6, 0, 2.6];
const WHEEL_SIDES = [-1.65, 1.65];
const CHASSIS = {halfX: 4.1, halfY: 0.35, halfZ: 1.5, up: 1.05};
const BOILER = {radius: 1.25, half: 2.5, round: 0.25, along: 1.4, up: 2.5};
const BAND = {radius: 1.36, half: 0.14, round: 0.08, alongs: [2.9, 0.6]};
const CABIN = {halfX: 1.25, halfY: 1.7, halfZ: 1.45, along: -2.4, up: 3};
const CABIN_ROOF = {halfX: 1.6, halfY: 0.2, halfZ: 1.8, up: 4.8};
const DOME = {radius: 0.42, half: 0.45, round: 0.2, along: 0.9, up: 4};
const FUNNEL = {reach: 0.8, half: 0.9, radius: 0.42, flare: 0.3, bore: 0.24, boreDepth: 0.4, round: 0.1, along: 2.8, up: 4.3, step: 0.8};
const CHASSIS_ROUND = 0.12;
const CABIN_ROUND = 0.15;
const QUARTER_TURN = 90;
const WHEEL_RADIUS = 0.85;
const DEGREES = Math.PI / 180;

interface TrainPart {
    readonly shape: Shape;
    readonly material: Material;
    readonly along: number;
    readonly up: number;
    readonly side: number;
    readonly turn: PartTurn;
}

enum PartTurn {
    Upright,
    Lengthwise,
    Sideways,
}

export function toyTrain(at: Placement, body: Color, cabin: Color): Prop[] {
    const wheel = cylinder(WHEEL_RADIUS, WHEEL.halfY, WHEEL.round), hub = cylinder(WHEEL.hubRadius, WHEEL.hubHalfY, WHEEL.hubRound);
    const parts: TrainPart[] = [
        part(box(CHASSIS.halfX, CHASSIS.halfY, CHASSIS.halfZ, CHASSIS_ROUND), plain(COAL, LACQUER), 0, CHASSIS.up, 0),
        part(cylinder(BOILER.radius, BOILER.half, BOILER.round), plain(body, LACQUER), BOILER.along, BOILER.up, 0, PartTurn.Lengthwise),
        ...BAND.alongs.map(along => part(cylinder(BAND.radius, BAND.half, BAND.round), plain(BRASS, LACQUER), along, BOILER.up, 0, PartTurn.Lengthwise)),
        part(box(CABIN.halfX, CABIN.halfY, CABIN.halfZ, CABIN_ROUND), plain(cabin, LACQUER), CABIN.along, CABIN.up, 0),
        part(box(CABIN_ROOF.halfX, CABIN_ROOF.halfY, CABIN_ROOF.halfZ, CABIN_ROUND), plain(body, LACQUER), CABIN.along, CABIN_ROOF.up, 0),
        part(funnel(), plain(CREAM, LACQUER), FUNNEL.along, FUNNEL.up, 0),
        part(cylinder(DOME.radius, DOME.half, DOME.round), plain(BRASS, LACQUER), DOME.along, DOME.up, 0),
    ];
    for (const along of AXLES) {
        for (const side of WHEEL_SIDES) parts.push(part(wheel, plain(cabin, LACQUER), along, WHEEL_RADIUS, side, PartTurn.Sideways), part(hub, plain(CREAM, LACQUER), along, WHEEL_RADIUS, side, PartTurn.Sideways));
    }
    const yaw = at.yaw ?? 0, cosine = Math.cos(yaw * DEGREES), sine = Math.sin(yaw * DEGREES);
    return parts.map(({shape: form, material, along, up, side, turn}) => new Prop(form, material, {
        x: at.x + cosine * along + sine * side,
        y: at.y + up,
        z: at.z - sine * along + cosine * side,
        yaw,
        pitch: turn === PartTurn.Sideways ? QUARTER_TURN : 0,
        roll: turn === PartTurn.Lengthwise ? QUARTER_TURN : 0,
    }));
}

function part(form: Shape, material: Material, along: number, up: number, side: number, turn = PartTurn.Upright): TrainPart {
    return {shape: form, material, along, up, side, turn};
}

function funnel(): Shape {
    return shape(FUNNEL.reach, FUNNEL.half, FUNNEL.reach, (x, y, z) => {
        const flare = FUNNEL.radius + FUNNEL.flare * Math.max(0, y);
        return Math.max(cylinderDistance(x, y, z, flare, FUNNEL.half, FUNNEL.round), FUNNEL.bore - Math.hypot(x, z) - Math.max(0, FUNNEL.boreDepth - y));
    }, FUNNEL.step);
}

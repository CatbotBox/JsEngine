import {brighter, paint} from "../color";
import {Placement, Prop} from "../prop";
import {cagedLamp, gauge} from "../props/engineFittings";
import {elbow, gear, grating, pipe, valveWheel} from "../props/machinery";
import {deckPlate, paintedMetal, rivetedPaint, wornMetal} from "../props/metalPaints";
import {box, cylinder} from "../shapes";
import {LACQUER, plain} from "../surface";

const TEAL = paint(0x2f7a82), DEEP_TEAL = paint(0x1d4c56), STEEL = paint(0x8a9da2), BRONZE = paint(0xd08038), COPPER = paint(0xb8643c), RED = paint(0xb0372a), IRON = paint(0x3d4a50);

const GEARS = [
    {x: -18.4, y: -2.6, z: -3.6, radius: 6.6, teeth: 28, spokes: 6, halfY: 0.6, yaw: 4, color: BRONZE},
    {x: -13.2, y: -2.6, z: 5.6, radius: 3.2, teeth: 14, spokes: 5, halfY: 0.6, yaw: 11, color: STEEL},
    {x: -23.6, y: -4.6, z: 8.6, radius: 6.2, teeth: 26, spokes: 6, halfY: 0.6, yaw: 0, color: STEEL},
    {x: 20.2, y: -3.2, z: 5.8, radius: 5.6, teeth: 24, spokes: 5, halfY: 0.6, yaw: 6, color: STEEL},
    {x: 13.2, y: -3.2, z: 0.4, radius: 2.5, teeth: 11, spokes: 4, halfY: 0.6, yaw: 9, color: BRONZE},
    {x: 13.4, y: -5.6, z: 9.4, radius: 4, teeth: 22, spokes: 6, halfY: 0.6, yaw: 0, color: IRON},
];
const PIPES = [
    {at: {x: 14.4, y: -1, z: -14.5, yaw: 90}, halfLength: 7.4, radius: 1.05, spacing: 5, color: COPPER},
    {at: {x: 26, y: -1, z: -5.1}, halfLength: 9.6, radius: 1.05, spacing: 5, color: COPPER},
    {at: {x: 21.8, y: -2.2, z: -9.6}, halfLength: 14, radius: 1.5, spacing: 7, color: TEAL},
    {at: {x: 26.6, y: 0.4, z: 4, yaw: 90}, halfLength: 24, radius: 0.8, spacing: 6, color: STEEL},
    {at: {x: -10.6, y: -1.4, z: 0, yaw: 90}, halfLength: 22, radius: 0.6, spacing: 7, color: COPPER},
    {at: {x: -22, y: -1.2, z: -12.6}, halfLength: 14, radius: 1.35, spacing: 6.5, color: TEAL},
    {at: {x: -27.4, y: -0.2, z: 0, yaw: 90}, halfLength: 22, radius: 1, spacing: 6, color: DEEP_TEAL},
    {at: {x: -24, y: -3.4, z: 12.6}, halfLength: 16, radius: 1, spacing: 6, color: TEAL},
    {at: {x: 23, y: -3.4, z: 13}, halfLength: 15, radius: 1.1, spacing: 6, color: TEAL},
];
export const LAMPS: readonly Placement[] = [{x: -14.4, y: 0.6, z: -9}, {x: 17.2, y: 0.4, z: -5.2}, {x: -17.4, y: 0, z: 10.2}, {x: 25, y: 0.8, z: 11}];
const GEAR_SHAFT = {share: 0.2, halfY: 5, round: 0.1, drop: 4};
const LAMP_POST = {radius: 0.3, halfY: 4, round: 0.05, drop: 4.6};
const PIPE_WEAR = 0.7;
const GEAR_SEED = 7;
const PIPE_SEED = 11;
const GIRDER_X = 8.4;
const LAMP_RADIUS = 0.62;
const LAMP_GLOW = 12;

export function engineRoomProps(): Prop[] {
    return [
        ...deck(),
        ...GEARS.map(({x, y, z, radius, teeth, spokes, halfY, yaw, color}, index) => new Prop(gear({radius, teeth, spokes, halfY}), wornMetal(color, index * GEAR_SEED), {x, y, z, yaw})),
        ...GEARS.map(({x, y, z, radius}) => new Prop(cylinder(radius * GEAR_SHAFT.share, GEAR_SHAFT.halfY, GEAR_SHAFT.round), wornMetal(STEEL, x), {x, y: y - GEAR_SHAFT.drop, z})),
        ...PIPES.map(({at, halfLength, radius, spacing, color}, index) => new Prop(pipe(halfLength, radius, spacing), paintedMetal(color, PIPE_WEAR, index * PIPE_SEED), at)),
        new Prop(elbow(2, 1.05), paintedMetal(COPPER, 0.7, 3), {x: 16.4, y: -1, z: -7.1, yaw: 180}),
        ...LAMPS.flatMap(at => cagedLamp(at, LAMP_RADIUS, LAMP_GLOW)),
        ...LAMPS.map(({x, y, z}) => new Prop(cylinder(LAMP_POST.radius, LAMP_POST.halfY, LAMP_POST.round), plain(IRON, LACQUER), {x, y: y - LAMP_POST.drop, z})),
        ...gauge({x: 20.6, y: 0, z: -9, pitch: 16, yaw: 12}, 1.35, 0.12),
        ...gauge({x: -23.4, y: 1.2, z: -12, pitch: 14, yaw: -10}, 1.2, 0.62),
        new Prop(valveWheel(2, 5), plain(RED, LACQUER), {x: -16.2, y: 1.6, z: -12.6, pitch: 12, yaw: 20}),
        new Prop(valveWheel(1.7, 5), plain(RED, LACQUER), {x: 26, y: 1.4, z: 1.2, pitch: 10, roll: -14}),
    ];
}

function deck(): Prop[] {
    const plates = [-24, -14, 14, 24].flatMap(x => [-15, -5, 5, 15].map(z => ({x, z})));
    return [
        ...plates.map(({x, z}, index) => new Prop(deckPlate(4.96, 4.96), rivetedPaint(DEEP_TEAL, 4.96, 4.96, index * 5), {x, y: -8.4, z})),
        new Prop(grating(8.8, 20, 1.1, 0.13), wornMetal(brighter(IRON, 0.7), 2), {x: 0, y: -7.6, z: 0}),
        new Prop(box(9, 0.6, 24, 0.1), paintedMetal(brighter(DEEP_TEAL, 0.4), 0.3, 1), {x: 0, y: -14, z: 0}),
        ...[-GIRDER_X, GIRDER_X].flatMap(x => [
            new Prop(box(1.1, 4.4, 24, 0.12), rivetedPaint(TEAL, 1.1, 24, x), {x, y: -4.4, z: 0}),
            new Prop(box(0.3, 0.3, 24, 0.08), paintedMetal(DEEP_TEAL, 0.6, x), {x, y: 0.2, z: 0}),
        ]),
    ];
}

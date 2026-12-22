import {paint} from "../color";
import {Prop} from "../prop";
import {Random} from "../random";
import {box, cylinder, sphere} from "../shapes";
import {chisel, chiselPaint, jar, ruler, rulerPaint, shaving, spinningTop} from "../props/benchTools";
import {pencil, pencilPaint, PENCIL_RADIUS} from "../props/pencil";
import {blockPaint, toyBlock} from "../props/toyBlock";
import {banded, enamel, swirledGlass} from "../props/toyPaints";
import {toyTrain} from "../props/toyTrain";
import {windowFrame} from "../props/windowFrame";
import {wood} from "../props/wood";
import {BRUSHED_METAL, plain, SATIN} from "../surface";

const BENCH = {light: paint(0x9a6a44), dark: paint(0x4e2f20)};
const BEECH = {light: paint(0xd9b27c), dark: paint(0xa9753f)};
const BOXWOOD = {light: paint(0xdcb45c), dark: paint(0xb98a3c)};
const RED = paint(0xc2362f), BLUE = paint(0x2f62b8), GREEN = paint(0x3c9a5a), YELLOW = paint(0xe0a52c), CREAM = paint(0xe6d8b8);
const PLANK_PITCH = 5.6;
const PLANK_HALF_WIDTH = 2.76;
const PLANK_ROWS = 8;
const PLANK_HALF_LENGTH = 23;
const PLANK_HALF_Y = 0.5;
const PLANK_ROUND = 0.14;
const JAR_PENCIL_SHARE = 0.8;
const BLOCK_HALF = 1.8;
const PENCIL_HALF = 5;
const JAR = {x: -19.2, z: -7, radius: 2.3, halfHeight: 2.6};

const WINDOW = {paneHalfX: 0.56, paneHalfZ: 0.72, barHalf: 0.13, columns: 3, rows: 3, border: 6};
const BLOCKS = [
    {x: -14.2, level: 0, z: 1.2, yaw: 24, color: RED},
    {x: -18.6, level: 0, z: 0.4, yaw: -8, color: BLUE},
    {x: -16.2, level: 1, z: 0.6, yaw: 38, color: YELLOW},
    {x: 13.8, level: 0, z: 7.4, yaw: 31, color: GREEN},
    {x: 22.4, level: 0, z: -7.6, yaw: 12, color: BLUE},
];
const PENCILS = [
    {x: -15.5, z: 9.8, yaw: 14, color: YELLOW},
    {x: -19.5, z: 7.4, yaw: -22, color: GREEN},
    {x: 15.6, z: -11, yaw: 160, color: RED},
];
const SHAVINGS = [
    {x: -12.4, z: -8.2, yaw: 30, radius: 1.3}, {x: -24.6, z: 5.2, yaw: 80, radius: 1.1}, {x: 18.6, z: 9.6, yaw: 200, radius: 1.5},
    {x: 21.6, z: 7.8, yaw: 120, radius: 1.1}, {x: 12.6, z: -5.8, yaw: 60, radius: 1.2}, {x: 23.4, z: 10.8, yaw: 10, radius: 0.9},
];
const MARBLES = [
    {x: -11.8, z: 5.4, radius: 0.85, base: BLUE, swirl: CREAM}, {x: -13.8, z: 6.4, radius: 0.7, base: GREEN, swirl: YELLOW},
    {x: 11.6, z: 2.4, radius: 0.9, base: RED, swirl: CREAM}, {x: 25.4, z: 3.6, radius: 0.8, base: BLUE, swirl: YELLOW}, {x: -24.6, z: -1.6, radius: 0.8, base: RED, swirl: YELLOW},
];

export function workshopProps(): Prop[] {
    return [
        ...planks(),
        ...BLOCKS.map(({x, level, z, yaw, color}, index) => new Prop(toyBlock(BLOCK_HALF), blockPaint(BLOCK_HALF, BEECH, color, index), {x, y: BLOCK_HALF * (1 + 2 * level), z, yaw})),
        ...PENCILS.map(({x, z, yaw, color}) => new Prop(pencil(PENCIL_HALF), pencilPaint(PENCIL_HALF, color), {x, y: PENCIL_RADIUS, z, yaw})),
        ...SHAVINGS.map(({x, z, yaw, radius}, index) => new Prop(shaving(radius, 0.8), wood(BEECH, index), {x, y: 0.8, z, yaw, pitch: index % 2 === 0 ? 0 : 70})),
        ...MARBLES.map(({x, z, radius, base, swirl}) => new Prop(sphere(radius), swirledGlass(base, swirl), {x, y: radius, z, yaw: x * 40, pitch: 35})),
        ...toyTrain({x: 17.8, y: 0, z: 0.6, yaw: 152}, RED, BLUE),
        ...filledJar(),
        new Prop(windowFrame(WINDOW), plain(CREAM, SATIN), {x: -30, y: 22.5, z: -18.6, yaw: 18}),
        new Prop(ruler(8, 1.1), rulerPaint(1.1, BOXWOOD), {x: -18, y: 0.14, z: -12, yaw: 9}),
        new Prop(chisel(4.6), chiselPaint(4.6, BOXWOOD), {x: 17, y: 0.75, z: -6.4, yaw: 24}),
        new Prop(spinningTop(1.6), banded(YELLOW, RED, 0.45), {x: -11.6, y: 1.2, z: -4, pitch: 38, yaw: 40}),
    ];
}

function planks(): Prop[] {
    return Array.from({length: PLANK_ROWS * 2}, (_, index) => {
        const row = index >> 1, isRight = index % 2 === 1;
        const joint = (row % 3 - 1) * 9;
        return new Prop(box(PLANK_HALF_LENGTH, PLANK_HALF_Y, PLANK_HALF_WIDTH, PLANK_ROUND), wood(BENCH, index + 1), {
            x: joint + (isRight ? PLANK_HALF_LENGTH : -PLANK_HALF_LENGTH) * 1.002, y: -0.5 - 0.06 * (index % 3), z: (row - PLANK_ROWS / 2) * PLANK_PITCH + 1.5,
        });
    });
}

function filledJar(): Prop[] {
    const random = new Random(41);
    const sticks = [YELLOW, RED, GREEN, BLUE, CREAM].map((color, index) => new Prop(pencil(PENCIL_HALF * JAR_PENCIL_SHARE), pencilPaint(PENCIL_HALF * JAR_PENCIL_SHARE, color), {
        x: JAR.x + Math.cos(index * 1.3) * 1.1, y: 4.6, z: JAR.z + Math.sin(index * 1.3) * 1.1, yaw: -index * 74 + random.between(-15, 15), roll: 74,
    }));
    return [
        new Prop(jar(JAR.radius, JAR.halfHeight), enamel(CREAM, BLUE, JAR.halfHeight), {x: JAR.x, y: JAR.halfHeight, z: JAR.z}),
        new Prop(cylinder(0.9, 0.2, 0.08), plain(YELLOW, BRUSHED_METAL), {x: -23.8, y: 0.2, z: 9.6}),
        new Prop(cylinder(0.55, 0.9, 0.1), plain(GREEN, SATIN), {x: 11.8, y: 0.9, z: -9.4}),
        ...sticks,
    ];
}

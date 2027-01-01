import {box, disc, inPixels, line, PIXEL_UNITS, polygon} from "./artKit";
import type {ArtPart, ArtStripes} from "./artParts";
import type {ArtPoint} from "./artShapes";
import {Color} from "@jsengine/engine/rendering";
import {TankModel} from "../../generated/resources";

export interface TankBlueprint {
    readonly tracks: readonly ArtPart[];
    readonly hull: readonly ArtPart[];
    readonly gun: readonly ArtPart[];
    readonly turret: readonly ArtPart[];
    readonly turretX: number;
}

export const LINK_UNITS = 0.6;

const TRACK_RGB = Color.hex("#5d646e");
const STEEL_RGB = Color.hex("#a9b4be");
const BRIGHT_STEEL_RGB = Color.hex("#dde5eb");
const DARK_STEEL_RGB = Color.hex("#666f7a");
const DARK_RGB = Color.hex("#1d2126");
const GLASS_RGB = Color.hex("#a8ecff");
const LAMP_RGB = Color.hex("#fff2b8");
const LENS_RGB = Color.hex("#ff4a3c");
const EXHAUST_RGB = Color.hex("#ff9a3c");
const HULL_TONE = 0.66;
const SEAM_TONE = 0.46;
const FENDER_TONE = 0.86;
const TOP_MIX = 0.3;
const HIGHLIGHT_MIX = 0.6;
const RELIEF = 0.24;
const LINKS: ArtStripes = {periodUnits: LINK_UNITS, light: 0.42, rolling: true};
const GRILLE: ArtStripes = {periodUnits: 0.4, light: 0.45};

function track(x: number, y: number, halfX: number, halfY: number): ArtPart {
    return {...box(x, y, halfX, halfY, 1.2, {rgb: TRACK_RGB, relief: 0.2, stripes: LINKS}), mirrored: true};
}

function gun(fromX: number, toX: number, width: number, brakeWidth: number): readonly ArtPart[] {
    const x = (fromX + toX) / 2, half = (toX - fromX) / 2;
    return [
        box(x, 0, half, width / 2, 0, {rgb: STEEL_RGB, casts: true, slides: true}),
        box(x, 0.5 - width / 2, half, 0.5, 0, {rgb: BRIGHT_STEEL_RGB, slides: true}),
        box(x, width / 2 - 0.5, half, 0.5, 0, {rgb: DARK_STEEL_RGB, slides: true}),
        box(toX - 2, 0, 2, brakeWidth / 2, 0, {rgb: DARK_STEEL_RGB, relief: RELIEF, slides: true}),
        box(toX - 2, 0, 0.5, brakeWidth / 2, 0, {rgb: DARK_RGB, slides: true}),
    ];
}

function hatch(x: number, y: number, radius: number): readonly ArtPart[] {
    return [disc(x, y, radius, {tone: SEAM_TONE}), disc(x, y, radius - 1, {mix: TOP_MIX}), box(x - 0.5, y - 0.5, 0.5, 0.5, 0, {mix: HIGHLIGHT_MIX})];
}

function bolt(x: number, y: number): ArtPart {
    return box(x, y, 0.5, 0.5, 0, {mix: HIGHLIGHT_MIX, mirrored: true});
}

function mirroredPoints(...upper: readonly ArtPoint[]): readonly ArtPoint[] {
    return [...upper, ...upper.map(([x, y]): ArtPoint => [x, -y]).reverse()];
}

function drawnInPixels(blueprint: TankBlueprint): TankBlueprint {
    return {tracks: blueprint.tracks.map(inPixels), hull: blueprint.hull.map(inPixels), gun: blueprint.gun.map(inPixels), turret: blueprint.turret.map(inPixels), turretX: blueprint.turretX * PIXEL_UNITS};
}

const PLAYER: TankBlueprint = {
    turretX: -1,
    tracks: [track(0, 9, 12, 3)],
    hull: [
        polygon(mirroredPoints([-11, 6], [7, 6], [12, 3]), 0, {tone: HULL_TONE, relief: RELIEF}),
        box(0, 8, 9, 1, 0, {tone: FENDER_TONE, mirrored: true}),
        box(0, 7.5, 9, 0.5, 0, {tone: 1.1, mirrored: true}),
        box(-8.5, 0, 1.5, 4, 0, {rgb: DARK_STEEL_RGB, stripes: {...GRILLE, across: true}}),
        box(9.5, 3.5, 0.5, 0.5, 0, {rgb: LAMP_RGB, mirrored: true}),
        line([6.5, 5], [6.5, -5], 0, {tone: SEAM_TONE}),
        bolt(4.5, 7.5), bolt(-6.5, 7.5),
    ],
    gun: gun(4, 22, 3, 5),
    turret: [
        polygon(mirroredPoints([-7, 3], [-4, 6], [3, 6], [7, 3]), 0, {mix: 0.04, relief: RELIEF, casts: true}),
        polygon(mirroredPoints([-5, 2], [-3, 4], [2, 4], [4.5, 2]), 0, {mix: TOP_MIX}),
        ...hatch(-1.5, 1, 2.2),
        box(3, -2.5, 1, 0.5, 0, {rgb: GLASS_RGB}),
    ],
};

const RUSHER: TankBlueprint = {
    turretX: -4,
    tracks: [track(-2, 9, 10, 3)],
    hull: [
        polygon(mirroredPoints([-11, 5], [-9, 6], [6, 6], [8, 5]), 0, {tone: HULL_TONE, relief: RELIEF}),
        box(-2, 8, 7, 1, 0, {tone: FENDER_TONE, mirrored: true}),
        box(-2, 7.5, 7, 0.5, 0, {tone: 1.1, mirrored: true}),
        line([2, 5.5], [6, 1.5], 0.7, {rgb: DARK_RGB, mirrored: true}),
        line([-1, 5.5], [3, 1.5], 0.7, {rgb: DARK_RGB, mirrored: true}),
        polygon(mirroredPoints([6.5, 12], [9, 12], [12, 5], [12, 0]), 0, {rgb: DARK_STEEL_RGB, relief: 0.35, casts: true}),
        polygon(mirroredPoints([8, 11], [9, 11], [11.5, 5], [11.5, 0], [10, 0], [10, 5]), 0, {rgb: STEEL_RGB}),
        polygon([[9.5, 10.5], [14, 8.5], [10.5, 7.5]], 0, {rgb: BRIGHT_STEEL_RGB, mirrored: true}),
        polygon([[11.5, 5.5], [15, 4], [11.5, 3]], 0, {rgb: BRIGHT_STEEL_RGB, mirrored: true}),
        box(-12, 3.5, 2, 1, 0, {rgb: DARK_STEEL_RGB, mirrored: true}),
        box(-13.5, 3.5, 0.5, 1, 0, {rgb: EXHAUST_RGB, mirrored: true}),
    ],
    gun: gun(0, 20, 4, 6),
    turret: [
        disc(0, 0, 6.3, {mix: 0.04, relief: RELIEF, casts: true}),
        disc(0, 0, 4, {mix: TOP_MIX}),
        box(0, 0, 2, 0.5, 0, {rgb: DARK_RGB}),
        box(-1.5, -2.5, 1, 0.5, 0, {mix: HIGHLIGHT_MIX}),
    ],
};

const FLANKER: TankBlueprint = {
    turretX: -2,
    tracks: [track(7.5, 9, 4.5, 3), track(-7.5, 9, 4.5, 3)],
    hull: [
        line([7.5, 8], [2, 2], 1.1, {rgb: DARK_STEEL_RGB, mirrored: true}),
        line([-7.5, 8], [-3, 2], 1.1, {rgb: DARK_STEEL_RGB, mirrored: true}),
        polygon(mirroredPoints([-12, 3], [-3, 6], [13, 1]), 0, {tone: HULL_TONE, relief: RELIEF, casts: true}),
        box(7.5, 9, 2.5, 1, 0, {tone: 0.95, mirrored: true}),
        box(7.5, 8.5, 2.5, 0.5, 0, {mix: TOP_MIX, mirrored: true}),
        box(-7.5, 9, 2.5, 1, 0, {tone: 0.95, mirrored: true}),
        box(-7.5, 8.5, 2.5, 0.5, 0, {mix: TOP_MIX, mirrored: true}),
        box(-9.5, 0, 1.5, 1.5, 0, {rgb: DARK_STEEL_RGB, stripes: GRILLE}),
        line([3, 2.4], [10, 0.8], 0, {mix: 0.4, mirrored: true}),
    ],
    gun: gun(3, 22, 2, 4),
    turret: [
        polygon(mirroredPoints([-6, 4], [-4, 5], [6, 1.5]), 0, {mix: 0.08, relief: RELIEF, casts: true}),
        polygon(mirroredPoints([-4, 2.5], [3.5, 0.8]), 0, {mix: 0.4}),
        disc(-2.5, 0, 1.5, {rgb: DARK_RGB}),
        box(-2.5, 0, 0.5, 1, 0, {rgb: GLASS_RGB}),
    ],
};

const SNIPER: TankBlueprint = {
    turretX: -5,
    tracks: [track(0, 7.5, 12.5, 2.5)],
    hull: [
        polygon(mirroredPoints([-12, 5], [6, 5], [12.5, 2.5]), 0, {tone: HULL_TONE, relief: RELIEF}),
        box(5.5, 0, 5, 2.5, 0, {tone: SEAM_TONE}),
        box(5.5, -2, 5, 0.5, 0, {tone: 0.34}),
        line([-11, 7], [-13, 10], 1, {rgb: DARK_STEEL_RGB, mirrored: true}),
        box(-13, 10.5, 1.5, 1.5, 0, {rgb: STEEL_RGB, relief: RELIEF, mirrored: true}),
        bolt(8.5, 3.5), bolt(2.5, 4),
    ],
    gun: [
        ...gun(0, 25, 2, 5),
        box(5, 0, 3.5, 1.5, 0, {tone: 0.84, relief: RELIEF, slides: true}),
        box(17.5, 0, 0.5, 2, 0, {rgb: DARK_STEEL_RGB, slides: true}),
    ],
    turret: [
        box(-0.5, 0, 6, 4.5, 1, {mix: 0.04, relief: RELIEF, casts: true}),
        box(-2, 1, 3, 2, 0, {mix: TOP_MIX}),
        disc(-2, 1, 1.5, {tone: SEAM_TONE}), box(-2.5, 0.5, 0.5, 0.5, 0, {mix: HIGHLIGHT_MIX}),
        box(1.5, -3, 3.5, 1, 0, {rgb: DARK_RGB}),
        box(1, -3.5, 3, 0.5, 0, {rgb: DARK_STEEL_RGB}),
        box(5.5, -3, 0.5, 1, 0, {rgb: LENS_RGB}),
    ],
};

const HEAVY: TankBlueprint = {
    turretX: -2,
    tracks: [track(0, 11.5, 15, 3.5)],
    hull: [
        polygon(mirroredPoints([-14, 8], [10, 8], [15, 5]), 0, {tone: HULL_TONE, relief: RELIEF}),
        ...[-9.5, 0, 9.5].flatMap(x => [box(x, 11.5, 4, 2.5, 0, {tone: FENDER_TONE, relief: RELIEF, mirrored: true}), bolt(x - 2.5, 10.5), bolt(x + 2.5, 10.5)]),
        box(-11.5, 0, 2, 5.5, 0, {rgb: DARK_STEEL_RGB, stripes: {...GRILLE, across: true}}),
        line([10, 7], [10, -7], 0, {tone: SEAM_TONE}),
        bolt(12.5, 4.5), bolt(8.5, 6.5),
    ],
    gun: [...gun(4, 28, 5, 8), box(9, 0, 3.5, 3.5, 0, {tone: 0.8, relief: RELIEF, slides: true})],
    turret: [
        polygon(mirroredPoints([-10, 4], [-6, 8], [3, 8], [8, 4]), 0, {mix: 0.02, relief: RELIEF, casts: true}),
        polygon(mirroredPoints([-7, 3], [-4.5, 5.5], [2, 5.5], [5, 3]), 0, {mix: 0.22}),
        ...hatch(-2.5, 2, 2.6),
        box(1.5, -3.5, 2, 1, 0, {rgb: DARK_RGB}),
        box(2.5, -3.5, 1, 0.5, 0, {rgb: GLASS_RGB}),
        bolt(4.5, 4), bolt(-7.5, 3.5),
    ],
};

export const TANK_BLUEPRINTS: Readonly<Record<TankModel, TankBlueprint>> = {
    [TankModel.Allrounder]: drawnInPixels(PLAYER),
    [TankModel.Rusher]: drawnInPixels(RUSHER),
    [TankModel.Flanker]: drawnInPixels(FLANKER),
    [TankModel.Sniper]: drawnInPixels(SNIPER),
    [TankModel.Heavy]: drawnInPixels(HEAVY),
};

import {flagstones} from "./flagstoneFloorPainter";
import {inlaidStone, paintedParquet} from "./floorPainters";
import {crackedIce, drySand} from "./iceAndSandPainters";
import {jadeSide, jadeTop} from "./jadeWallPainters";
import {steelPlates} from "./steelFloorPainter";
import {steelSide, steelTop} from "./steelWallPainters";
import {stoneSide, stoneTop} from "./stoneWallPainters";
import type {SurfacePainter} from "./surfaceImage";
import {woodSide, woodTop} from "./woodWallPainters";

export interface Shine {
    readonly specular: number;
    readonly shininess: number;
}

export interface BoardLook {
    readonly name: string;
    readonly floor: SurfacePainter;
    readonly wallTop: SurfacePainter;
    readonly wallSide: SurfacePainter;
    readonly floorShine: Shine;
    readonly wallShine: Shine;
    readonly slabShade: readonly [r: number, g: number, b: number];
}

export interface SharedFloor {
    readonly name: string;
    readonly material: string;
    readonly painter: SurfacePainter;
    readonly shine: Shine;
}

const ROUGH_STONE_SHINE: Shine = {specular: 0.08, shininess: 14};

export const BOARD_LOOKS: readonly BoardLook[] = [
    {
        name: "world1",
        floor: paintedParquet,
        wallTop: woodTop,
        wallSide: woodSide,
        floorShine: {specular: 0.12, shininess: 24},
        wallShine: {specular: 0.16, shininess: 28},
        slabShade: [0.5, 0.42, 0.36],
    },
    {
        name: "world2",
        floor: steelPlates,
        wallTop: steelTop,
        wallSide: steelSide,
        floorShine: {specular: 0.3, shininess: 36},
        wallShine: {specular: 0.45, shininess: 40},
        slabShade: [0.42, 0.45, 0.48],
    },
    {
        name: "world3",
        floor: inlaidStone,
        wallTop: jadeTop,
        wallSide: jadeSide,
        floorShine: {specular: 0.4, shininess: 60},
        wallShine: {specular: 0.4, shininess: 56},
        slabShade: [0.52, 0.38, 0.62],
    },
    {
        name: "world4",
        floor: flagstones,
        wallTop: stoneTop,
        wallSide: stoneSide,
        floorShine: ROUGH_STONE_SHINE,
        wallShine: ROUGH_STONE_SHINE,
        slabShade: [0.44, 0.42, 0.5],
    },
];

export const SHARED_FLOORS: readonly SharedFloor[] = [
    {name: "ice", material: "Ice", painter: crackedIce, shine: {specular: 0.7, shininess: 80}},
    {name: "sand", material: "Sand", painter: drySand, shine: {specular: 0, shininess: 1}},
];

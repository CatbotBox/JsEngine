import {Color} from "@jsengine/engine/rendering";

export const ArenaTheme = {
    Town: "town",
    Depot: "depot",
    Fortress: "fortress",
    Ruins: "ruins",
    Bunkers: "bunkers",
    Trenches: "trenches",
} as const;

export type ArenaTheme = typeof ArenaTheme[keyof typeof ArenaTheme];

export const GroundPattern = {
    Paving: 0,
    Plates: 1,
    Flagstones: 2,
    Ripples: 3,
    Grass: 4,
    Mud: 5,
} as const;

export type GroundPattern = typeof GroundPattern[keyof typeof GroundPattern];

export interface GroundLook {
    readonly pattern: GroundPattern;
    readonly rgb: Color;
    readonly patchRgb: Color;
    readonly patchUnits: number;
    readonly seamRgb: Color;
    readonly lightShare: number;
    readonly markShare: number;
    readonly tileUnits: number;
}

export interface WallLook {
    readonly rgb: Color;
    readonly heightUnits: number;
}

export interface ArenaThemeLook {
    readonly ground: GroundLook;
    readonly wall: WallLook;
    readonly shadowOpacity: number;
}

export const ARENA_THEMES: Readonly<Record<ArenaTheme, ArenaThemeLook>> = {
    town: {
        ground: {pattern: GroundPattern.Paving, rgb: Color.hex("#5a5e61"), patchRgb: Color.hex("#5a5e61"), patchUnits: 7, seamRgb: Color.hex("#4b4f52"), lightShare: 0.6, markShare: 0, tileUnits: 4},
        wall: {rgb: Color.hex("#a1968c"), heightUnits: 1.7},
        shadowOpacity: 0.42,
    },
    depot: {
        ground: {pattern: GroundPattern.Plates, rgb: Color.hex("#3f4d54"), patchRgb: Color.hex("#3f4d54"), patchUnits: 6, seamRgb: Color.hex("#334047"), lightShare: 0.6, markShare: 0, tileUnits: 4},
        wall: {rgb: Color.hex("#7d8790"), heightUnits: 1.7},
        shadowOpacity: 0.42,
    },
    fortress: {
        ground: {pattern: GroundPattern.Flagstones, rgb: Color.hex("#5a6771"), patchRgb: Color.hex("#5a6771"), patchUnits: 6, seamRgb: Color.hex("#4c5862"), lightShare: 0.6, markShare: 0, tileUnits: 10 / 3},
        wall: {rgb: Color.hex("#7c8894"), heightUnits: 1.7},
        shadowOpacity: 0.4,
    },
    ruins: {
        ground: {pattern: GroundPattern.Ripples, rgb: Color.hex("#96794f"), patchRgb: Color.hex("#8c7049"), patchUnits: 9, seamRgb: Color.hex("#6a5237"), lightShare: 0, markShare: 0, tileUnits: 10 / 3},
        wall: {rgb: Color.hex("#cfb07e"), heightUnits: 1.7},
        shadowOpacity: 0.4,
    },
    bunkers: {
        ground: {pattern: GroundPattern.Grass, rgb: Color.hex("#4c6040"), patchRgb: Color.hex("#465939"), patchUnits: 7, seamRgb: Color.hex("#384730"), lightShare: 0, markShare: 0.2, tileUnits: 2},
        wall: {rgb: Color.hex("#a2a499"), heightUnits: 1.5},
        shadowOpacity: 0.42,
    },
    trenches: {
        ground: {pattern: GroundPattern.Mud, rgb: Color.hex("#54483d"), patchRgb: Color.hex("#4b4036"), patchUnits: 6, seamRgb: Color.hex("#2d2621"), lightShare: 0, markShare: 0.16, tileUnits: 3},
        wall: {rgb: Color.hex("#8a6847"), heightUnits: 1.4},
        shadowOpacity: 0.45,
    },
};

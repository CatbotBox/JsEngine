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
    readonly rgb: number;
    readonly patchRgb: number;
    readonly patchUnits: number;
    readonly seamRgb: number;
    readonly lightShare: number;
    readonly markShare: number;
    readonly tileUnits: number;
}

export interface WallLook {
    readonly rgb: number;
    readonly heightUnits: number;
}

export interface ArenaThemeLook {
    readonly ground: GroundLook;
    readonly wall: WallLook;
    readonly shadowOpacity: number;
}

export const ARENA_THEMES: Readonly<Record<ArenaTheme, ArenaThemeLook>> = {
    town: {
        ground: {pattern: GroundPattern.Paving, rgb: 0x5a5e61, patchRgb: 0x5a5e61, patchUnits: 7, seamRgb: 0x4b4f52, lightShare: 0.6, markShare: 0, tileUnits: 4},
        wall: {rgb: 0xa1968c, heightUnits: 1.7},
        shadowOpacity: 0.42,
    },
    depot: {
        ground: {pattern: GroundPattern.Plates, rgb: 0x3f4d54, patchRgb: 0x3f4d54, patchUnits: 6, seamRgb: 0x334047, lightShare: 0.6, markShare: 0, tileUnits: 4},
        wall: {rgb: 0x7d8790, heightUnits: 1.7},
        shadowOpacity: 0.42,
    },
    fortress: {
        ground: {pattern: GroundPattern.Flagstones, rgb: 0x5a6771, patchRgb: 0x5a6771, patchUnits: 6, seamRgb: 0x4c5862, lightShare: 0.6, markShare: 0, tileUnits: 10 / 3},
        wall: {rgb: 0x7c8894, heightUnits: 1.7},
        shadowOpacity: 0.4,
    },
    ruins: {
        ground: {pattern: GroundPattern.Ripples, rgb: 0x96794f, patchRgb: 0x8c7049, patchUnits: 9, seamRgb: 0x6a5237, lightShare: 0, markShare: 0, tileUnits: 10 / 3},
        wall: {rgb: 0xcfb07e, heightUnits: 1.7},
        shadowOpacity: 0.4,
    },
    bunkers: {
        ground: {pattern: GroundPattern.Grass, rgb: 0x4c6040, patchRgb: 0x465939, patchUnits: 7, seamRgb: 0x384730, lightShare: 0, markShare: 0.2, tileUnits: 2},
        wall: {rgb: 0xa2a499, heightUnits: 1.5},
        shadowOpacity: 0.42,
    },
    trenches: {
        ground: {pattern: GroundPattern.Mud, rgb: 0x54483d, patchRgb: 0x4b4036, patchUnits: 6, seamRgb: 0x2d2621, lightShare: 0, markShare: 0.16, tileUnits: 3},
        wall: {rgb: 0x8a6847, heightUnits: 1.4},
        shadowOpacity: 0.45,
    },
};

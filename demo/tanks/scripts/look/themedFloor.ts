import type {LookConfig} from "../../generated/resources";
import {ARENA_THEMES} from "../art/arenaThemes";
import type {ArenaTheme} from "../art/arenaThemes";
import {mixedRgb, scaledRgb} from "./pixelCanvas";

const FLOOR_LIGHT = 0.42;
const FLOOR_THEME_SHARE = 0.75;
const GRID_LIGHT = 1.22;
const CRACK_LIGHT = 0.7;
const SHADOW_LIGHT = 0.5;

export function themedFloorLook(look: LookConfig, theme: ArenaTheme): LookConfig {
    const floorRgb = mixedRgb(look.floorRgb, scaledRgb(ARENA_THEMES[theme].ground.rgb, FLOOR_LIGHT), FLOOR_THEME_SHARE);
    return {...look, floorRgb, floorGridRgb: scaledRgb(floorRgb, GRID_LIGHT), floorCrackRgb: scaledRgb(floorRgb, CRACK_LIGHT), floorShadowRgb: scaledRgb(floorRgb, SHADOW_LIGHT)};
}

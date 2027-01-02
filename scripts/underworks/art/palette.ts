import {flat, shaded} from "../../shopkeeper/art/ink";
import type {Ink} from "../../shopkeeper/art/ink";

export const PIXELS_PER_UNIT = 8;
export const TILE_PX = 32;

export const ROCK_TOP = "#5d4d63";
export const ROCK_SPECK = "#6d5c73";
export const ROCK_DENT = "#4f4155";
export const ROCK_RIM = "#9c86a0";
export const ROCK_FACE = "#3d3144";
export const ROCK_FACE_LIGHT = "#4a3c51";
export const SOFT_TOP = "#86624b";
export const SOFT_SPECK = "#a07a5d";
export const SOFT_DENT = "#6c4d3a";
export const SOFT_RIM = "#c79a72";
export const SOFT_FACE = "#553b2d";
export const SOFT_FACE_LIGHT = "#68493a";
export const WALL_TOP = "#2c6670";
export const WALL_SPECK = "#37757f";
export const WALL_DENT = "#235760";
export const WALL_RIM = "#7cc4c4";
export const WALL_FACE = "#173e47";
export const WALL_FACE_LIGHT = "#1f4b55";
export const FLOOR = "#8f7a68";
export const FLOOR_LIGHT = "#9d8876";
export const FLOOR_DARK = "#7e6a59";
export const FLOOR_STONE = "#77706c";
export const PLATE = "#b3c1c3";
export const PLATE_LIGHT = "#c2cfd0";
export const PLATE_SEAM = "#98a8ab";
export const PLATE_RIVET = "#7f9093";

export const STEEL: Ink = shaded("#a9c6c8", "#6f9599", "#456a70");
export const DARK_STEEL: Ink = shaded("#5b8a90", "#37636b", "#234750");
export const BRASS: Ink = shaded("#ffd98a", "#e0a443", "#a86d28");
export const RED_PAINT: Ink = shaded("#ff8d6e", "#dc5238", "#9c3026");
export const HOLE: Ink = flat("#20262c");
export const LAMP_GLASS: Ink = flat("#fff2b0");

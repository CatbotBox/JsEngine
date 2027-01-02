import {flat, shaded} from "../../shopkeeper/art/ink";
import type {Ink} from "../../shopkeeper/art/ink";

export const PIXELS_PER_UNIT = 8;
export const TILE_PX = 32;

export const STEEL: Ink = shaded("#a9c6c8", "#6f9599", "#456a70");
export const DARK_STEEL: Ink = shaded("#5b8a90", "#37636b", "#234750");
export const BRASS: Ink = shaded("#ffd98a", "#e0a443", "#a86d28");
export const RED_PAINT: Ink = shaded("#ff8d6e", "#dc5238", "#9c3026");
export const HOLE: Ink = flat("#20262c");
export const LAMP_GLASS: Ink = flat("#fff2b0");

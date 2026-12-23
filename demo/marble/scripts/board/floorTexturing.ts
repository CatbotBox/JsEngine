import type {TexturePoint} from "./worldMeshBuilder";

export interface FloorTexturing {
    readonly originUnits: number;
    readonly spanUnits: number;
}

const FLOOR_TEXTURE_SPAN_UNITS = 2;
const LIGHT_MAP_SPAN_UNITS = 20;
const LIGHT_MAP_ORIGIN_UNITS = -10;

export const TILED_FLOOR: FloorTexturing = {originUnits: 0, spanUnits: FLOOR_TEXTURE_SPAN_UNITS};
export const LIGHT_MAPPED_FLOOR: FloorTexturing = {originUnits: LIGHT_MAP_ORIGIN_UNITS, spanUnits: LIGHT_MAP_SPAN_UNITS};
export const LIGHT_MAPPED_TEXTURE_REPEATS = LIGHT_MAP_SPAN_UNITS / FLOOR_TEXTURE_SPAN_UNITS;

export function floorTextureAt({originUnits, spanUnits}: FloorTexturing, x: number, z: number): TexturePoint {
    return [(x - originUnits) / spanUnits, (z - originUnits) / spanUnits];
}

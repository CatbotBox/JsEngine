import type {TexturePoint} from "./worldMeshBuilder";

export interface FloorTexturing {
    readonly originXUnits: number;
    readonly originZUnits: number;
    readonly spanUnits: number;
}

export const FLOOR_TEXTURE_SPAN_UNITS = 2;
export const TILED_FLOOR: FloorTexturing = {originXUnits: 0, originZUnits: 0, spanUnits: FLOOR_TEXTURE_SPAN_UNITS};

export function floorTextureAt({originXUnits, originZUnits, spanUnits}: FloorTexturing, x: number, z: number): TexturePoint {
    return [(x - originXUnits) / spanUnits, (z - originZUnits) / spanUnits];
}

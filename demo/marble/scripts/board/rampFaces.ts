import {asFloat32Array, MAT4_ELEMENT} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {floorTextureAt} from "./floorTexturing";
import type {FloorTexturing} from "./floorTexturing";
import type {Footprint} from "./footprints";
import type {Corner, Point, TexturePoint, WorldMeshBuilder} from "./worldMeshBuilder";

export interface RampBox {
    readonly footprint: Footprint;
    readonly matrix: ReadonlyVec<16>;
}

export interface RampFaces {
    readonly ramp: RampBox;
    readonly floor: WorldMeshBuilder;
    readonly rims: WorldMeshBuilder;
    readonly texturing: FloorTexturing;
    readonly floorMaterial: string;
    readonly rimMaterial: string;
    readonly sideMaterial: string;
    readonly rimWidthUnits: number;
    readonly rimDropUnits: number;
    readonly sideTextureLengthUnits: number;
}

const LOW = -1;
const HIGH = 1;
const TEXTURE_TOP = 0.98;
const TEXTURE_BOTTOM = 0.02;
const NO_TEXTURE: TexturePoint = [0, 0];
const SIDES = [LOW, HIGH] as const;

export function addRamp(faces: RampFaces): void {
    const {ramp, floor, rims, texturing, rimWidthUnits, rimDropUnits, sideTextureLengthUnits} = faces;
    const m = asFloat32Array(ramp.matrix);
    const halfWidth = m[MAT4_ELEMENT.m00], halfHeight = Math.hypot(m[MAT4_ELEMENT.m11], m[MAT4_ELEMENT.m21]);
    const up: Point = [0, m[MAT4_ELEMENT.m11] / halfHeight, m[MAT4_ELEMENT.m21] / halfHeight];
    const rimEdge = HIGH - rimWidthUnits / halfWidth, rimLow = HIGH - rimDropUnits / halfHeight;
    const pointAt = (x: number, y: number, z: number): Point => [
        m[MAT4_ELEMENT.m00] * x + m[MAT4_ELEMENT.m03],
        m[MAT4_ELEMENT.m11] * y + m[MAT4_ELEMENT.m12] * z + m[MAT4_ELEMENT.m13],
        m[MAT4_ELEMENT.m21] * y + m[MAT4_ELEMENT.m22] * z + m[MAT4_ELEMENT.m23],
    ];
    const floorCorner = (x: number, z: number): Corner => {
        const point = pointAt(x, HIGH, z);
        return {point, normal: up, texture: floorTextureAt(texturing, point[0], point[2])};
    };
    floor.quad(faces.floorMaterial,
        floorCorner(-rimEdge, LOW), floorCorner(-rimEdge, HIGH), floorCorner(rimEdge, HIGH), floorCorner(rimEdge, LOW));
    for (const side of SIDES) {
        const out: Point = [side, 0, 0];
        const inner = (z: number): Corner => ({point: pointAt(side * rimEdge, HIGH, z), normal: up, texture: NO_TEXTURE});
        const outer = (z: number): Corner => ({point: pointAt(side, rimLow, z), normal: out, texture: NO_TEXTURE});
        const wall = (y: number, z: number, v: number): Corner => {
            const point = pointAt(side, y, z);
            return {point, normal: out, texture: [point[2] / sideTextureLengthUnits, v]};
        };
        const near = -side, far = side;
        rims.quad(faces.rimMaterial, inner(near), inner(far), outer(far), outer(near));
        rims.quad(faces.sideMaterial,
            wall(LOW, near, TEXTURE_BOTTOM), wall(rimLow, near, TEXTURE_TOP),
            wall(rimLow, far, TEXTURE_TOP), wall(LOW, far, TEXTURE_BOTTOM));
    }
}

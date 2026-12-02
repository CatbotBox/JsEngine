import {MAT4_ELEMENT, MAT4_FLOATS, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../../engine/math/mat4Layout";
import {GpuShadowFrustum} from "./gpuShadowFrustum";
import {CUBE_FACES} from "./gpuShadowSettings";

const CUBE_FACE_TAN_HALF_ANGLE = 1;

export const CUBE_FACE_POSITIVE_X = 0;
export const CUBE_FACE_NEGATIVE_X = 1;
export const CUBE_FACE_POSITIVE_Y = 2;
export const CUBE_FACE_NEGATIVE_Y = 3;
export const CUBE_FACE_POSITIVE_Z = 4;
export const CUBE_FACE_NEGATIVE_Z = 5;

export const CUBE_FACE_BASES: readonly (readonly number[])[] = [
    [0, 0, -1, 0, 1, 0, 1, 0, 0],
    [0, 0, 1, 0, 1, 0, -1, 0, 0],
    [1, 0, 0, 0, 0, -1, 0, 1, 0],
    [1, 0, 0, 0, 0, 1, 0, -1, 0],
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
    [-1, 0, 0, 0, 1, 0, 0, 0, -1],
];

export class GpuShadowCube {
    public readonly faces: readonly GpuShadowFrustum[] = Array.from({length: CUBE_FACES}, () => new GpuShadowFrustum());
    public readonly viewToLightOffset = new Float32Array(MAT4_FLOATS);
    private originX = 0;
    private originY = 0;
    private originZ = 0;

    public get texelSpread(): number {
        return this.faces[CUBE_FACE_POSITIVE_X].texelSpread;
    }

    public get depthScale(): number {
        return this.faces[CUBE_FACE_POSITIVE_X].depthScale;
    }

    public get depthOffset(): number {
        return this.faces[CUBE_FACE_POSITIVE_X].depthOffset;
    }

    public aim(originX: number, originY: number, originZ: number, near: number, far: number, mapSize: number): void {
        this.originX = originX;
        this.originY = originY;
        this.originZ = originZ;
        for (let face = 0; face < CUBE_FACES; face++) this.faces[face].aim(originX, originY, originZ, CUBE_FACE_BASES[face], CUBE_FACE_TAN_HALF_ANGLE, near, far, mapSize);
    }

    public cullBehind(normalX: number, normalY: number, normalZ: number): void {
        for (const face of this.faces) face.cullBehind(normalX, normalY, normalZ);
    }

    public finishView(camera: Float64Array): void {
        const out = this.viewToLightOffset;
        for (let i = 0; i < MAT4_FLOATS; i++) out[i] = camera[i];
        out[MAT4_TRANSLATION_X] = camera[MAT4_TRANSLATION_X] - this.originX * camera[MAT4_ELEMENT.m33];
        out[MAT4_TRANSLATION_Y] = camera[MAT4_TRANSLATION_Y] - this.originY * camera[MAT4_ELEMENT.m33];
        out[MAT4_TRANSLATION_Z] = camera[MAT4_TRANSLATION_Z] - this.originZ * camera[MAT4_ELEMENT.m33];
    }
}

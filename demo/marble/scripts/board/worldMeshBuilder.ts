import {asFloat32Array, MAT4_ELEMENT, Vec} from "@jsengine/engine/math";
import type {ReadonlyVec} from "@jsengine/engine/math";
import {Material, Mesh, MeshBuilder} from "@jsengine/engine/rendering/3d";

export type Point = readonly [x: number, y: number, z: number];
export type TexturePoint = readonly [u: number, v: number];

export interface Corner {
    readonly point: Point;
    readonly normal: Point;
    readonly texture: TexturePoint;
}

const NOT_FOUND = -1;

export interface HostPlacement {
    readonly offset: Point;
    readonly scale: Point;
}

export function placementOf(matrix: ReadonlyVec<16>): HostPlacement {
    const m = asFloat32Array(matrix);
    return {
        offset: [m[MAT4_ELEMENT.m03], m[MAT4_ELEMENT.m13], m[MAT4_ELEMENT.m23]],
        scale: [m[MAT4_ELEMENT.m00], m[MAT4_ELEMENT.m11], m[MAT4_ELEMENT.m22]],
    };
}

export class WorldMeshBuilder {
    private readonly _builder = new MeshBuilder();

    public constructor(private readonly _host: HostPlacement, private readonly _materials: readonly Material[]) {}

    public get isEmpty(): boolean {
        return this._builder.triangles.length === 0;
    }

    public triangle(material: string, a: Corner, b: Corner, c: Corner): void {
        const first = this.addCorners(material, [a, b, c]);
        this._builder.triangles.push(Vec.alloc3(first, first + 1, first + 2));
    }

    public quad(material: string, a: Corner, b: Corner, c: Corner, d: Corner): void {
        const first = this.addCorners(material, [a, b, c, d]);
        this._builder.triangles.push(Vec.alloc3(first, first + 1, first + 2), Vec.alloc3(first, first + 2, first + 3));
    }

    public build(): Mesh {
        return new Mesh(this._builder);
    }

    private addCorners(material: string, corners: readonly Corner[]): number {
        const builder = this._builder, first = builder.vertices.length, slot = this.slotOf(material);
        const {offset, scale} = this._host;
        for (const {point, normal, texture} of corners) {
            builder.vertices.push(Vec.alloc3(
                (point[0] - offset[0]) / scale[0],
                (point[1] - offset[1]) / scale[1],
                (point[2] - offset[2]) / scale[2]));
            builder.normals.push(Vec.alloc3(normal[0] * scale[0], normal[1] * scale[1], normal[2] * scale[2]));
            builder.uvs.push(Vec.alloc2(...texture));
            builder.vertexMaterial.push(slot);
        }
        return first;
    }

    private slotOf(name: string): number {
        const materials = this._builder.materials, existing = materials.findIndex(material => material.name === name);
        if (existing !== NOT_FOUND) return existing;
        materials.push(this._materials.find(material => material.name === name) ?? new Material(name));
        return materials.length - 1;
    }
}

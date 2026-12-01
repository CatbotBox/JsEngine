import {Vec, Vec2, Vec3} from "../../math/types/vec";
import type {Material} from "./material";

export class MeshBuilder {
    public vertices: Vec3[] = []
    public normals: Vec3[] = []
    public uvs: Vec2[] = []
    public triangles: Vec3[] = []
    public materials: Material[] = []
    public vertexMaterial: number[] = []

    public verify() {
        this.verifySize();
        this.verifyTriangles();
    }

    public generateNormals(keepExisting?: readonly boolean[]): void {
        this.verifyTriangles();
        const vertices = this.vertices;
        const normals = this.normals;
        const generated: Vec3[] = new Array(vertices.length);
        for (let i = 0; i < vertices.length; i++) {
            generated[i] = Vec.alloc3();
        }

        const edgeAB = Vec.alloc3();
        const edgeAC = Vec.alloc3();
        const areaWeightedFaceNormal = Vec.alloc3();
        for (const triangle of this.triangles) {
            const ia = Vec.x(triangle) | 0, ib = Vec.y(triangle) | 0, ic = Vec.z(triangle) | 0;
            Vec.subInto(edgeAB, vertices[ib], vertices[ia]);
            Vec.subInto(edgeAC, vertices[ic], vertices[ia]);
            Vec.crossInto(areaWeightedFaceNormal, edgeAB, edgeAC);
            Vec.addInto(generated[ia], generated[ia], areaWeightedFaceNormal);
            Vec.addInto(generated[ib], generated[ib], areaWeightedFaceNormal);
            Vec.addInto(generated[ic], generated[ic], areaWeightedFaceNormal);
        }

        normals.length = vertices.length;
        for (let i = 0; i < vertices.length; i++) {
            if (keepExisting !== undefined && keepExisting[i] === true && normals[i] !== undefined) continue;
            normals[i] = Vec.normalizeInto(generated[i], generated[i]);
        }
    }

    public generateUvs(): void {
        this.uvs.length = this.vertices.length;
        for (let i = 0; i < this.vertices.length; i++) {
            this.uvs[i] = Vec.alloc2()
        }
    }

    private verifySize() {
        if (this.vertices.length != this.uvs.length) {
            throw new Error("All vertices must have a matching UV coordinate");
        }

        if (this.vertices.length != this.normals.length) {
            throw new Error("All vertices must have a matching normal");
        }

        if (this.vertexMaterial.length !== 0 && this.vertexMaterial.length !== this.vertices.length) {
            throw new Error("All vertices must have a material index when any does");
        }

        const materialCount = Math.max(1, this.materials.length);
        for (const materialIndex of this.vertexMaterial) {
            if (materialIndex < 0 || materialIndex >= materialCount || materialIndex !== Math.floor(materialIndex))
                throw new Error(`Invalid material index ${materialIndex}: expected [0, ${materialCount})`);
        }
    }

    private verifyTriangles() {
        const vertexCount = this.vertices.length;
        for (const triangle of this.triangles) {
            for (let i = 0; i < 3; i++) {
                const index = Vec.get(triangle, i);
                if (index >= vertexCount || index < 0 || index !== Math.floor(index))
                    throw new Error(`Invalid triangle: vertex index ${index} out of range [0, ${vertexCount})`);
            }
        }
    }
}

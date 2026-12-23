import {Material, Mesh} from "@jsengine/engine/rendering/3d";

export type Point = readonly [x: number, y: number, z: number];

export interface Placement {
    readonly at: Point;
    readonly stretch?: Point;
    readonly turnRad?: number;
}

export const UNIT: Point = [1, 1, 1];
const NOT_FOUND = -1;
const FLOATS = 3;
const NO_TURN_RAD = 0;
const X = 0;
const Y = 1;
const Z = 2;

function turnedBy([x, y, z]: Point, turnRad: number): Point {
    const cos = Math.cos(turnRad), sin = Math.sin(turnRad);
    return [x * cos + z * sin, y, z * cos - x * sin];
}

function unitOf([x, y, z]: Point): Point {
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
}

function pointAt(raw: Float32Array, index: number): Point {
    const start = index * FLOATS;
    return [raw[start + X], raw[start + Y], raw[start + Z]];
}

export class PartAssembler {
    private readonly vertices: number[] = [];
    private readonly normals: number[] = [];
    private readonly uvs: number[] = [];
    private readonly triangles: number[] = [];
    private readonly slots: number[] = [];
    private readonly materials: Material[] = [];

    public constructor(private readonly hostScale: Point = UNIT) {}

    public add(partOrMissing: Mesh | undefined, ...placements: readonly Placement[]): this {
        if (partOrMissing === undefined) return this;
        for (const placement of placements) this.place(partOrMissing, placement);
        return this;
    }

    public build(): Mesh {
        return new Mesh({
            data: new Float32Array([...this.vertices, ...this.normals, ...this.uvs, ...this.triangles]),
            vertCount: this.vertices.length / FLOATS,
            triangleCount: this.triangles.length / FLOATS,
            materials: this.materials,
            vertexMaterial: new Uint16Array(this.slots),
        });
    }

    private place(part: Mesh, {at, stretch = UNIT, turnRad = NO_TURN_RAD}: Placement): void {
        const first = this.vertices.length / FLOATS, host = this.hostScale, slots = part.materials.map(material => this.slotOf(material));
        for (let vertex = 0; vertex < part.vertCount; vertex++) {
            const [x, y, z] = pointAt(part.vertices.raw, vertex), [normalX, normalY, normalZ] = pointAt(part.normals.raw, vertex);
            const point = turnedBy([x * stretch[X], y * stretch[Y], z * stretch[Z]], turnRad);
            const normal = turnedBy([normalX / stretch[X], normalY / stretch[Y], normalZ / stretch[Z]], turnRad);
            this.vertices.push((point[X] + at[X]) / host[X], (point[Y] + at[Y]) / host[Y], (point[Z] + at[Z]) / host[Z]);
            this.normals.push(...unitOf([normal[X] * host[X], normal[Y] * host[Y], normal[Z] * host[Z]]));
            this.uvs.push(...pointAt(part.uvs.raw, vertex));
            this.slots.push(slots[part.vertexMaterial[vertex]]);
        }
        const corners = part.triangles.raw;
        for (let corner = 0; corner < part.triangleCount * FLOATS; corner++) this.triangles.push(first + corners[corner]);
    }

    private slotOf(material: Material): number {
        const existing = this.materials.findIndex(known => known.name === material.name);
        if (existing !== NOT_FOUND) return existing;
        this.materials.push(material);
        return this.materials.length - 1;
    }
}

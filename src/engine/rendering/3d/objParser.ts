import {Vec, Vec2, Vec3} from "../../math/types/vec";
import {Material} from "./material";
import type {MaterialLibrary} from "../../assets/mtlParser";
import {MeshBuilder} from "./meshBuilder";

const OBJ_VERTEX = "v ";
const OBJ_UV = "vt ";
const OBJ_NORMAL = "vn ";
const OBJ_FACE = "f ";
const OBJ_USE_MATERIAL = "usemtl ";
const OBJ_MATERIAL_LIBRARY = "mtllib ";
const OBJ_COMMENT = '#';
const PART_SEPARATOR = '/';
const MIN_FACE_CORNERS = 3;
const DECIMAL = 10;

const UNASSIGNED_INDEX = -1;
const NO_CORNER = -1;
const NOT_FOUND = -1;

export class ObjParser {
    public readonly materialLibraryNames: string[] = [];

    private readonly builder = new MeshBuilder();
    private readonly filePositions: Vec3[] = [];
    private readonly fileUvs: Vec2[] = [];
    private readonly fileNormals: Vec3[] = [];
    private readonly newestCornerAt: number[] = [];
    private readonly olderCornerThere: number[] = [];
    private readonly cornerUvs: number[] = [];
    private readonly cornerNormals: number[] = [];
    private readonly cornerHasFileNormal: boolean[] = [];
    private readonly materialIndexByName = new Map<string, number>();
    private currentMaterialIndex = UNASSIGNED_INDEX;

    public constructor(data: string) {
        for (const rawLine of data.split(/\r?\n/)) {
            this.parseLine(rawLine.trim());
        }
    }

    public applyMaterialLibrary(library: MaterialLibrary): void {
        const materials = this.builder.materials;
        for (let i = 0; i < materials.length; i++) {
            const resolved = library.get(materials[i].name);
            if (resolved !== undefined) materials[i] = resolved;
        }
    }

    public toMeshBuilder(): MeshBuilder {
        const builder = this.builder;
        builder.generateNormals(this.cornerHasFileNormal);
        return builder;
    }

    private parseLine(line: string): void {
        if (line.length === 0 || line[0] === OBJ_COMMENT) return;
        if (line.startsWith(OBJ_VERTEX)) {
            this.parseVertex(line);
        } else if (line.startsWith(OBJ_UV)) {
            this.parseUv(line);
        } else if (line.startsWith(OBJ_NORMAL)) {
            this.parseNormal(line);
        } else if (line.startsWith(OBJ_FACE)) {
            this.parseFace(line);
        } else if (line.startsWith(OBJ_USE_MATERIAL)) {
            this.currentMaterialIndex = this.materialIndexFor(line.substring(OBJ_USE_MATERIAL.length).trim());
        } else if (line.startsWith(OBJ_MATERIAL_LIBRARY)) {
            this.materialLibraryNames.push(line.substring(OBJ_MATERIAL_LIBRARY.length).trim());
        }
    }

    private parseVertex(line: string): void {
        const components = parseNumberList(line, OBJ_VERTEX.length);
        if (components.length >= 3) {
            this.filePositions.push(Vec.alloc3(components[0], components[1], components[2]));
        }
    }

    private parseUv(line: string): void {
        const components = parseNumberList(line, OBJ_UV.length);
        if (components.length >= 2) {
            this.fileUvs.push(Vec.alloc2(components[0], components[1]));
        }
    }

    private parseNormal(line: string): void {
        const components = parseNumberList(line, OBJ_NORMAL.length);
        if (components.length >= 3) {
            this.fileNormals.push(Vec.alloc3(components[0], components[1], components[2]));
        }
    }

    private parseFace(line: string): void {
        const corners = line.substring(OBJ_FACE.length).trim().split(/\s+/);
        if (corners.length < MIN_FACE_CORNERS) return;
        if (this.currentMaterialIndex === UNASSIGNED_INDEX) {
            this.currentMaterialIndex = this.materialIndexFor(Material.DEFAULT_NAME);
        }

        const cornerIndices: number[] = new Array(corners.length);
        for (let i = 0; i < corners.length; i++) {
            const corner = corners[i], firstSeparator = corner.indexOf(PART_SEPARATOR), secondSeparator = firstSeparator === NOT_FOUND ? NOT_FOUND : corner.indexOf(PART_SEPARATOR, firstSeparator + 1);
            cornerIndices[i] = this.cornerIndexFor(
                objIndexAt(corner, 0, this.filePositions.length),
                firstSeparator === NOT_FOUND ? UNASSIGNED_INDEX : objIndexAt(corner, firstSeparator + 1, this.fileUvs.length),
                secondSeparator === NOT_FOUND ? UNASSIGNED_INDEX : objIndexAt(corner, secondSeparator + 1, this.fileNormals.length),
            );
        }

        for (let i = 2; i < cornerIndices.length; i++) {
            this.builder.triangles.push(Vec.of<3>([cornerIndices[0], cornerIndices[i - 1], cornerIndices[i]]));
        }
    }

    private cornerIndexFor(positionIndex: number, uvIndex: number, normalIndex: number): number {
        const builder = this.builder, newest = this.newestCornerAt[positionIndex] ?? NO_CORNER;
        for (let corner = newest; corner !== NO_CORNER; corner = this.olderCornerThere[corner]) {
            if (this.cornerUvs[corner] === uvIndex && this.cornerNormals[corner] === normalIndex && builder.vertexMaterial[corner] === this.currentMaterialIndex) return corner;
        }

        const index = builder.vertices.length;
        const position = this.filePositions[positionIndex];
        if (position === undefined) throw new Error(`Invalid face: vertex index ${positionIndex + 1} is not defined`);
        builder.vertices.push(position);
        const uv = this.fileUvs[uvIndex];
        builder.uvs.push(uv === undefined ? Vec.alloc2() : uv);
        const normal = this.fileNormals[normalIndex];
        builder.normals.push(normal === undefined ? Vec.alloc3() : Vec.normalizeInto(Vec.alloc3(), normal));
        this.cornerHasFileNormal.push(normal !== undefined);
        builder.vertexMaterial.push(this.currentMaterialIndex);
        this.newestCornerAt[positionIndex] = index;
        this.olderCornerThere.push(newest);
        this.cornerUvs.push(uvIndex);
        this.cornerNormals.push(normalIndex);
        return index;
    }

    private materialIndexFor(name: string): number {
        const existing = this.materialIndexByName.get(name);
        if (existing !== undefined) return existing;
        const index = this.builder.materials.length;
        this.builder.materials.push(new Material(name));
        this.materialIndexByName.set(name, index);
        return index;
    }
}

function parseNumberList(line: string, prefixLength: number): number[] {
    return line.substring(prefixLength).trim().split(/\s+/).map(Number.parseFloat);
}

function objIndexAt(corner: string, start: number, definedCount: number): number {
    const oneBased = Number.parseInt(start === 0 ? corner : corner.substring(start), DECIMAL);
    if (Number.isNaN(oneBased)) return UNASSIGNED_INDEX;
    return oneBased > 0 ? oneBased - 1 : definedCount + oneBased;
}

import {Vec} from "../../math/types/vec";
import {Vec3Array, VecArray} from "../../math/types/vecArray";
import {loadMaterialTextures, Material} from "./material";
import {MaterialLibrary, parseMtl} from "../../assets/mtlParser";
import {readMeshCache, writeMeshCache} from "../../assets/meshCache";
import {buildLodParts, LodBuildOptions} from "./meshLod";
import type {AssetLoadOptions, FileSource} from "../../platform";
import {dirname, joinPath} from "../../platform";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {MeshBuilder} from "./meshBuilder";
import {ObjParser} from "./objParser";

const NO_SOURCE_FILE: string | undefined = undefined;

export class Mesh {
    public readonly data: Vec3Array;
    public readonly vertCount: number;
    public readonly triangleCount: number;
    public readonly materials: readonly Material[];
    public readonly vertexMaterial: Uint16Array;
    public readonly sourcePath: string | undefined;

    private _bounds?: Float32Array;
    private _lods: Mesh[] = [this];

    public get lods(): readonly Mesh[] {
        return this._lods;
    }

    public attachLods(coarserLevels: readonly Mesh[]): void {
        this._lods = [this, ...coarserLevels];
    }

    public get bounds(): Float32Array {
        if (this._bounds === undefined) {
            const bounds = new Float32Array(AABB_STRIDE);
            const raw = this.vertices.raw;
            const count = this.vertCount * 3;
            let xMin = Number.POSITIVE_INFINITY, yMin = Number.POSITIVE_INFINITY, zMin = Number.POSITIVE_INFINITY;
            let xMax = Number.NEGATIVE_INFINITY, yMax = Number.NEGATIVE_INFINITY, zMax = Number.NEGATIVE_INFINITY;
            for (let i = 0; i < count; i += 3) {
                const x = raw[i], y = raw[i + 1], z = raw[i + 2];
                if (x < xMin) xMin = x;
                if (x > xMax) xMax = x;
                if (y < yMin) yMin = y;
                if (y > yMax) yMax = y;
                if (z < zMin) zMin = z;
                if (z > zMax) zMax = z;
            }
            if (this.vertCount === 0) {
                bounds.fill(0);
            } else {
                bounds[0] = xMin;
                bounds[1] = yMin;
                bounds[2] = zMin;
                bounds[3] = xMax;
                bounds[4] = yMax;
                bounds[5] = zMax;
            }
            this._bounds = bounds;
        }
        return this._bounds;
    }

    private get verticesIndexStart(): number {
        return 0;
    }

    private get normalsIndexStart(): number {
        return this.verticesIndexStart + this.vertCount;
    }

    private get uvsIndexStart(): number {
        return this.normalsIndexStart + this.vertCount;
    }

    private get triangleIndexStart(): number {
        return this.uvsIndexStart + this.vertCount;
    }

    public get vertices(): Vec3Array {
        return this.data.subarray(this.verticesIndexStart, this.verticesIndexStart + this.vertCount)
    }

    public get normals(): Vec3Array {
        return this.data.subarray(this.normalsIndexStart, this.normalsIndexStart + this.vertCount)
    }

    public get uvs(): Vec3Array {
        return this.data.subarray(this.uvsIndexStart, this.uvsIndexStart + this.vertCount);
    }

    public get triangles(): Vec3Array {
        return this.data.subarray(this.triangleIndexStart, this.triangleIndexStart + this.triangleCount);
    }

    public materialOfTriangle(triangleIndex: number): Material {
        const firstCorner = this.triangles.raw[triangleIndex * 3] | 0;
        return this.materials[this.vertexMaterial[firstCorner]];
    }

    public constructor(source: MeshBuilder | MeshParts, sourcePath: string | undefined = NO_SOURCE_FILE) {
        this.sourcePath = sourcePath;
        if (source instanceof MeshBuilder) {
            source.verify();
            this.triangleCount = source.triangles.length;
            this.vertCount = source.vertices.length;
            const data = [...source.vertices, ...source.normals, ...source.uvs.map(uv => Vec.alloc3(Vec.x(uv), Vec.y(uv), 0)), ...source.triangles];
            this.data = new VecArray(data, 3);
            this.materials = source.materials.length > 0 ? [...source.materials] : [Material.default()];
            this.vertexMaterial = new Uint16Array(this.vertCount);
            this.vertexMaterial.set(source.vertexMaterial.slice(0, this.vertCount));
        } else {
            this.triangleCount = source.triangleCount;
            this.vertCount = source.vertCount;
            this.data = new VecArray(this.vertCount * 3 + this.triangleCount, 3);
            this.data.raw.set(source.data);
            this.materials = source.materials.length > 0 ? [...source.materials] : [Material.default()];
            this.vertexMaterial = new Uint16Array(source.vertexMaterial);
        }
    }

    public static fromFile(filePath: string, options: MeshLoadOptions): Mesh {
        const fileType = filePath.slice(filePath.lastIndexOf("."));
        if (fileType !== '.obj') {
            throw Error(`Unable to parse file: ${filePath}. Reason ${fileType} not supported`);
        }
        const files = options.files;
        const directory = dirname(filePath);
        const useCache = options.cache ?? true;
        const lodOptions = options.lod === false ? undefined : options.lod === true || options.lod === undefined ? {} : options.lod;
        const cached = useCache ? readMeshCache(filePath, files) : undefined;
        let mesh: Mesh;
        if (cached !== undefined) {
            const library = loadMaterialLibraries(directory, cached.materialLibraryNames, files);
            const materials = cached.materialNames.map(name => library.get(name) ?? new Material(name));
            mesh = new Mesh({data: cached.data, vertCount: cached.vertCount, triangleCount: cached.triangleCount, materials, vertexMaterial: cached.vertexMaterial}, filePath);
            if (lodOptions !== undefined) mesh.attachLods(cached.lods.map(level => new Mesh({...level, materials})));
        } else {
            const parser = new ObjParser(files.readText(filePath));
            parser.applyMaterialLibrary(loadMaterialLibraries(directory, parser.materialLibraryNames, files));
            mesh = new Mesh(parser.toMeshBuilder(), filePath);
            if (lodOptions !== undefined) mesh.attachLods(Mesh.buildLods(mesh, lodOptions));
            if (useCache) writeMeshCache(filePath, mesh, parser.materialLibraryNames, files);
        }
        loadMaterialTextures(mesh.materials, {files, inflate: options.inflate});
        return mesh;
    }

    public static buildLods(mesh: Mesh, options: Partial<LodBuildOptions> = {}): Mesh[] {
        return buildLodParts(mesh, options).map(parts => new Mesh(parts));
    }

    public static parseObj(data: string, materialLibrary?: MaterialLibrary): Mesh {
        const parser = new ObjParser(data);
        if (materialLibrary !== undefined) parser.applyMaterialLibrary(materialLibrary);
        return new Mesh(parser.toMeshBuilder(), NO_SOURCE_FILE);
    }
}

export interface MeshParts {
    readonly data: Float32Array;
    readonly vertCount: number;
    readonly triangleCount: number;
    readonly materials: readonly Material[];
    readonly vertexMaterial: Uint16Array;
}

export interface MeshLoadOptions extends AssetLoadOptions {
    cache?: boolean;
    lod?: boolean | Partial<LodBuildOptions>;
}

function loadMaterialLibraries(directory: string, libraryNames: readonly string[], files: FileSource): MaterialLibrary {
    const merged: MaterialLibrary = new Map();
    for (const libraryName of libraryNames) {
        const libraryPath = joinPath(directory, libraryName);
        if (!files.exists(libraryPath)) continue;
        for (const [name, material] of parseMtl(files.readText(libraryPath), directory)) merged.set(name, material);
    }
    return merged;
}

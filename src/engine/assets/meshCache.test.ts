import {describe, expect, test} from "../testing/harness";
import {Color} from "../rendering/color";
import {Mesh} from "../rendering/3d/mesh";
import {MESH_CACHE_FOLDER, meshCachePathFor, readMeshCache} from "./meshCache";
import {packRgb} from "../rendering/3d/material";
import {inflate} from "./image/inflate";
import {fsFileSource} from "../testing/fsFileSource";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;
const disk = {files: fsFileSource(fs), inflate};

const OBJ = `mtllib model.mtl
v 0 0 0
v 1 0 0
v 0 1 0
v 1 1 0
vt 0 0
vt 1 0
vt 0 1
vt 1 1
vn 0 0 1
usemtl red
f 1/1/1 2/2/1 3/3/1
usemtl blue
f 2/2/1 4/4/1 3/3/1
usemtl unlisted
f 1/1/1 3/3/1 4/4/1
`;
const MTL = "newmtl red\nKd 1 0 0\nnewmtl blue\nKd 0 0 1\n";

interface ModelFiles {
    objPath: string;
    mtlPath: string;
    cachePath: string;
}

function withFreshModel(run: (model: ModelFiles) => void): void {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-meshcache-"));
    try {
        const objPath = path.join(directory, "model.obj");
        const mtlPath = path.join(directory, "model.mtl");
        fs.writeFileSync(objPath, OBJ);
        fs.writeFileSync(mtlPath, MTL);
        run({objPath, mtlPath, cachePath: meshCachePathFor(objPath)});
    } finally {
        fs.rmSync(directory, {recursive: true, force: true});
        fs.rmSync(path.dirname(meshCachePathFor(path.join(directory, "model.obj"))), {recursive: true, force: true});
    }
}

function describeMesh(mesh: Mesh) {
    return {
        data: Array.from(mesh.data.raw),
        vertexMaterial: Array.from(mesh.vertexMaterial),
        materials: mesh.materials.map(material => [material.name, material.diffuseColor]),
        secondTriangleMaterial: mesh.materialOfTriangle(1).name,
    };
}

describe("mesh cache", () => {
    test("meshCachePathFor keeps every obj's cache inside the cache folder without collisions", () => {
        const cacheOf = (objPath: string) => meshCachePathFor(objPath).slice(MESH_CACHE_FOLDER.length + 1);
        expect(meshCachePathFor("models/cube/cube.obj")).toBe(`${MESH_CACHE_FOLDER}/models/cube/cube.obj.meshcache`);
        expect(cacheOf("./models//cube/./cube.obj")).toBe("models/cube/cube.obj.meshcache");
        expect(cacheOf("models\\cube\\cube.obj")).toBe("models/cube/cube.obj.meshcache");
        expect(cacheOf("models/../props/rock.obj")).toBe("props/rock.obj.meshcache");
        expect(cacheOf("../../shared/rock.obj")).toBe("@up-2/shared/rock.obj.meshcache");
        expect(cacheOf("/../srv/rock.obj")).toBe("@root/srv/rock.obj.meshcache");
        expect(cacheOf("/srv/models/rock.obj")).toBe("@root/srv/models/rock.obj.meshcache");
        expect(cacheOf("C:\\models\\rock.obj")).toBe("@drive-C-root/models/rock.obj.meshcache");
        expect(cacheOf("C:rock.obj")).toBe("@drive-C/rock.obj.meshcache");
        expect(cacheOf("@up-2/shared/rock.obj")).toBe("@@up-2/shared/rock.obj.meshcache");
        expect(cacheOf("@@up-2/shared/rock.obj")).toBe("@@@up-2/shared/rock.obj.meshcache");
    });

    test("the first load writes the cache and the second load reproduces the mesh from it", () => withFreshModel(model => {
        const parsed = Mesh.fromFile(model.objPath, disk);
        expect(fs.existsSync(model.cachePath)).toBe(true);
        const cachedWriteTime = fs.statSync(model.cachePath).mtimeMs;

        const fromCache = Mesh.fromFile(model.objPath, disk);
        expect(fs.statSync(model.cachePath).mtimeMs).toBe(cachedWriteTime);
        expect(describeMesh(fromCache)).toEqual(describeMesh(parsed));
        expect(fromCache.vertCount).toBe(9);
        expect(fromCache.triangleCount).toBe(3);
        expect(fromCache.materials[2].name).toBe("unlisted");
        expect(fromCache.materials[2].diffuseColor).toBe(Color.hex("#ffffff"));
    }));

    test("readMeshCache rejects stale, truncated and corrupt files", () => withFreshModel(model => {
        Mesh.fromFile(model.objPath, disk);
        const valid = readMeshCache(model.objPath, disk.files)!;
        expect(valid.vertCount).toBe(9);
        expect(valid.triangleCount).toBe(3);
        expect(valid.materialNames).toEqual(["red", "blue", "unlisted"]);
        expect(valid.materialLibraryNames).toEqual(["model.mtl"]);

        const future = new Date(Date.now() + 5000);
        fs.utimesSync(model.objPath, future, future);
        expect(readMeshCache(model.objPath, disk.files)).toBeUndefined();

        Mesh.fromFile(model.objPath, disk);
        expect(readMeshCache(model.objPath, disk.files)).toBeDefined();
        fs.appendFileSync(model.objPath, "\n");
        expect(readMeshCache(model.objPath, disk.files)).toBeUndefined();

        Mesh.fromFile(model.objPath, disk);
        fs.truncateSync(model.cachePath, fs.statSync(model.cachePath).size - 10);
        expect(readMeshCache(model.objPath, disk.files)).toBeUndefined();

        Mesh.fromFile(model.objPath, disk);
        const bytes = fs.readFileSync(model.cachePath);
        bytes[0] = 0;
        fs.writeFileSync(model.cachePath, bytes);
        expect(readMeshCache(model.objPath, disk.files)).toBeUndefined();
    }));

    test("materials come from the live .mtl on a cache hit", () => withFreshModel(model => {
        Mesh.fromFile(model.objPath, disk);
        fs.writeFileSync(model.mtlPath, "newmtl red\nKd 0 1 0\nnewmtl blue\nKd 0 0 1\n");
        const reloaded = Mesh.fromFile(model.objPath, disk);
        expect(reloaded.materials[0].diffuseColor).toBe(packRgb(0, 1, 0));
        expect(readMeshCache(model.objPath, disk.files)).toBeDefined();
    }));

    test("cache: false loads without touching the disk cache", () => withFreshModel(model => {
        const mesh = Mesh.fromFile(model.objPath, {...disk, cache: false});
        expect(mesh.triangleCount).toBe(3);
        expect(fs.existsSync(model.cachePath)).toBe(false);
    }));
});

import {describe, expect, test} from "../testing/harness";
import {registerBuiltinImageDecoders} from "../assets/image/builtinDecoders";
import {dirname, isAbsolutePath, joinPath, normalizePath} from "./paths";
import {MemoryFileSource, MemoryPlatform} from "../testing/memoryPlatform";
import {deflateStored} from "../testing/storedDeflate";
import type {FileSource} from "./platform";
import {Color} from "../rendering/color";
import {Mesh} from "../rendering/3d/mesh";
import {inflate} from "../assets/image/inflate";
import {encodePng} from "../assets/image/png";
import {encodePpm} from "../assets/image/ppm";
import {meshCachePathFor} from "../assets/meshCache";
import {SpriteImage} from "../rendering/2d/spriteImage";

registerBuiltinImageDecoders();

describe("path helpers", () => {
    test("joinPath normalizes separators, dot segments and parent references", () => {
        expect(joinPath("./demo/3d", "cube.mtl")).toBe("demo/3d/cube.mtl");
        expect(joinPath("models", "textures\\leaf.png")).toBe("models/textures/leaf.png");
        expect(joinPath("models/sub", "../tex.png")).toBe("models/tex.png");
        expect(joinPath(".", "a.png")).toBe("a.png");
        expect(joinPath("", "a.png")).toBe("a.png");
        expect(joinPath("/abs", "a.png")).toBe("/abs/a.png");
        expect(joinPath("C:\\models", "a.png")).toBe("C:/models/a.png");
        expect(joinPath("..", "a.png")).toBe("../a.png");
    });

    test("normalizePath keeps leading parent references and collapses the rest", () => {
        expect(normalizePath("a//b/./c")).toBe("a/b/c");
        expect(normalizePath("../a")).toBe("../a");
        expect(normalizePath("a/..")).toBe(".");
        expect(normalizePath("/..")).toBe("/");
        expect(normalizePath("")).toBe(".");
    });

    test("dirname takes the directory of a file path with either separator", () => {
        expect(dirname("./demo/3d/cube.obj")).toBe("./demo/3d");
        expect(dirname("cube.obj")).toBe(".");
        expect(dirname("/cube.obj")).toBe("/");
        expect(dirname("C:\\models\\cube.obj")).toBe("C:\\models");
        expect(dirname("C:\\cube.obj")).toBe("C:\\");
    });

    test("isAbsolutePath recognises root and drive paths only", () => {
        expect(isAbsolutePath("/textures/a.png")).toBe(true);
        expect(isAbsolutePath("C:/textures/a.png")).toBe(true);
        expect(isAbsolutePath("C:\\textures\\a.png")).toBe(true);
        expect(isAbsolutePath("textures/a.png")).toBe(false);
        expect(isAbsolutePath("./a.png")).toBe(false);
    });
});

const TRIANGLE_OBJ = `mtllib tri.mtl
v 0 0 0
v 1 0 0
v 0 1 0
vt 0 0
vt 1 0
vt 0 1
usemtl Checker
f 1/1 2/2 3/3
`;

function checkerRgba(): Uint8Array {
    return new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
}

function triangleFiles(texture: "ppm" | "png"): Record<string, string | Uint8Array> {
    const texturePath = texture === "ppm" ? "models/textures/checker.ppm" : "models/textures/checker.png";
    return {
        "models/tri.obj": TRIANGLE_OBJ,
        "models/tri.mtl": `newmtl Checker\nKd 1 0 0\nmap_Kd textures\\checker.${texture}\n`,
        [texturePath]: texture === "ppm" ? encodePpm(2, 2, checkerRgba()) : encodePng(2, 2, checkerRgba(), deflateStored),
    };
}

describe("loaders on a memory file source", () => {
    test("an obj loads with its mtl and texture, and caches into the project's cache folder", () => {
        const files = new MemoryFileSource(triangleFiles("ppm"));
        const mesh = Mesh.fromFile("./models/tri.obj", {files, inflate});
        expect(mesh.triangleCount).toBe(1);
        expect(mesh.materials[0].diffuseColor).toBe(Color.hex("#ff0000"));
        expect(mesh.materials[0].diffuseTexture!.width).toBe(2);
        expect(files.exists(meshCachePathFor("models/tri.obj"))).toBe(true);

        const objStat = files.stat("models/tri.obj");
        files.set("models/tri.obj", "#".repeat(objStat.size), objStat.mtimeMs);
        const fromCache = Mesh.fromFile("models/tri.obj", {files, inflate});
        expect(fromCache.triangleCount).toBe(1);
        expect(fromCache.materials[0].diffuseTexture!.width).toBe(2);
    });

    test("a source without stat or write still loads, without a cache", () => {
        const backing = new MemoryFileSource(triangleFiles("ppm"));
        const readOnly: FileSource = {
            readBytes: path => backing.readBytes(path),
            readText: path => backing.readText(path),
            exists: path => backing.exists(path),
        };
        const mesh = Mesh.fromFile("models/tri.obj", {files: readOnly, inflate});
        expect(mesh.triangleCount).toBe(1);
        expect(mesh.materials[0].diffuseTexture).toBeDefined();
        expect(backing.exists(meshCachePathFor("models/tri.obj"))).toBe(false);
    });

    test("a whole MemoryPlatform serves as loader options, PNGs inflating through it", () => {
        let inflated = 0;
        const platform = new MemoryPlatform({
            files: triangleFiles("png"),
            inflate: bytes => {
                inflated++;
                return inflate(bytes);
            },
        });
        const mesh = Mesh.fromFile("models/tri.obj", platform);
        expect(inflated).toBe(1);
        expect(mesh.materials[0].diffuseTexture!.height).toBe(2);
    });

    test("SpriteImage.fromFile caches per file source", () => {
        const red = new MemoryFileSource({"s.ppm": encodePpm(1, 1, new Uint8Array([255, 0, 0, 255]))});
        const blue = new MemoryFileSource({"s.ppm": encodePpm(1, 1, new Uint8Array([0, 0, 255, 255]))});
        const fromRed = SpriteImage.fromFile("s.ppm", {files: red, inflate});
        const fromBlue = SpriteImage.fromFile("s.ppm", {files: blue, inflate});
        expect(SpriteImage.fromFile("s.ppm", {files: red, inflate})).toBe(fromRed);
        expect(fromBlue).not.toBe(fromRed);
        expect(fromRed.rgba[0]).toBe(255);
        expect(fromBlue.rgba[2]).toBe(255);
    });
});

import {describe, expect, test} from "../../../engine/testing/harness";
import {Vec} from "../../../engine/math/types/vec";
import {Mesh} from "../../../engine/rendering/3d/mesh";
import {MeshBuilder} from "../../../engine/rendering/3d/meshBuilder";
import {Material} from "../../../engine/rendering/3d/material";
import {Texture} from "../../../engine/rendering/3d/texture";
import {ScreenBuffer} from "../screenBuffer";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {MeshRasterizer, MeshRasterizerConfig, TextureStore} from "../../../engine/rendering/3d/software";
import {CellResolveConfig, CellResolveTarget} from "./cellResolveTarget";
import {FaceCulling} from "../../../engine/rendering/3d/faceCulling";
import {CellRenderSettings} from "../cellRenderSettings";
import type {VertexShading} from "../../../engine/rendering/3d/lighting";

const WIDTH = 8, HEIGHT = 8;
const BACK_FACING = true;
const FRONT_FACING = false;
const FIXED_SIZE = false;

type RenderConfig = MeshRasterizerConfig & CellResolveConfig;

function config(overrides: Partial<RenderConfig> = {}): RenderConfig {
    return {
        maxDepthFade: 1000, colorQuantMask: 0xFFFFFF, supersample: 1, workerCount: 0,
        threadTriangleThreshold: Number.MAX_SAFE_INTEGER, threadAreaThreshold: Number.POSITIVE_INFINITY, textures: true,
        ...overrides,
    };
}

function beginFrame(rasterizer: MeshRasterizer, buffer: ScreenBuffer, frameConfig: RenderConfig): void {
    const target = new CellResolveTarget();
    target.begin(buffer, frameConfig);
    rasterizer.beginFrame(target, WIDTH, HEIGHT, frameConfig);
}

const identityModelView = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

function screenQuad(material: Material): Mesh {
    const builder = new MeshBuilder();
    const hw = WIDTH / 2, hh = HEIGHT / 2;
    builder.vertices.push(Vec.alloc3(-hw, -hh, 1), Vec.alloc3(hw, -hh, 1), Vec.alloc3(hw, hh, 1), Vec.alloc3(-hw, hh, 1));
    builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(1, 1), Vec.alloc2(0, 1));
    builder.triangles.push(Vec.alloc3(0, 2, 1), Vec.alloc3(0, 3, 2));
    builder.materials.push(material);
    builder.vertexMaterial.push(0, 0, 0, 0);
    builder.generateNormals();
    return new Mesh(builder);
}

const QUAD_VERTICES = 4;

function uniformShading(vertexCount: number, diffuse: number[], specular: number[]): VertexShading {
    const diffuseRgb = new Float64Array(vertexCount * 3), specularRgb = new Float64Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
        diffuseRgb.set(diffuse, i * 3);
        specularRgb.set(specular, i * 3);
    }
    return {diffuseRgb, specularRgb, hasSpecular: true};
}

function rgbaOf(colors: number[][]): Uint8Array {
    const out = new Uint8Array(colors.length * 4);
    colors.forEach(([r, g, b, a], i) => out.set([r, g, b, a ?? 255], i * 4));
    return out;
}

function render(mesh: Mesh, overrides: Partial<RenderConfig> = {}, shading: VertexShading | null = null): ScreenBuffer {
    const screenSize = new ScreenSize();
    screenSize.x = WIDTH;
    screenSize.y = HEIGHT;
    const buffer = new ScreenBuffer();
    buffer.beginFrame({screenSize}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
    const rasterizer = new MeshRasterizer();
    beginFrame(rasterizer, buffer, config(overrides));
    rasterizer.addMesh(mesh, identityModelView, undefined, 1, 0xFFFFFF, shading);
    rasterizer.endFrame();
    rasterizer.dispose();
    return buffer;
}

describe("MeshRasterizer textures", () => {
    const twoByTwo = Texture.fromRgba(2, 2, rgbaOf([[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]]));

    test("an untextured quad fills the screen with its material color", () => {
        const buffer = render(screenQuad(new Material("flat", 0x336699)));
        expect(buffer.rgbAt(0, 0)).toBe(0x336699);
        expect(buffer.rgbAt(WIDTH - 1, HEIGHT - 1)).toBe(0x336699);
    });

    test("uv (0,1) is the top-left texel and uv (0,0) the bottom-left, matching obj convention", () => {
        const material = new Material("checker", 0xFFFFFF);
        material.diffuseTexture = twoByTwo;
        const buffer = render(screenQuad(material));
        expect(buffer.rgbAt(1, 1)).toBe(0xFF0000);
        expect(buffer.rgbAt(WIDTH - 2, 1)).toBe(0x00FF00);
        expect(buffer.rgbAt(1, HEIGHT - 2)).toBe(0x0000FF);
        expect(buffer.rgbAt(WIDTH - 2, HEIGHT - 2)).toBe(0xFFFFFF);
    });

    test("the texel is modulated by the material color", () => {
        const material = new Material("tinted", 0x808080);
        material.diffuseTexture = twoByTwo;
        const buffer = render(screenQuad(material));
        expect(buffer.rgbAt(WIDTH - 2, 1)).toBe(0x008000);
        expect(buffer.rgbAt(WIDTH - 2, HEIGHT - 2)).toBe(0x808080);
    });

    test("texels with alpha below 128 are cut out and leave the background", () => {
        const material = new Material("cutout", 0xFFFFFF);
        material.diffuseTexture = Texture.fromRgba(2, 2, rgbaOf([[255, 0, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255, 127]]));
        const buffer = render(screenQuad(material));
        expect(buffer.rgbAt(1, 1)).toBeUndefined();
        expect(buffer.rgbAt(WIDTH - 2, HEIGHT - 2)).toBeUndefined();
        expect(buffer.rgbAt(1, HEIGHT - 2)).toBe(0x0000FF);
    });

    test("textures can be switched off in the config", () => {
        const material = new Material("checker", 0xABCDEF);
        material.diffuseTexture = twoByTwo;
        const buffer = render(screenQuad(material), {textures: false});
        expect(buffer.rgbAt(1, 1)).toBe(0xABCDEF);
    });

    test("a vertex highlight is added on top of the texel instead of being tinted by it", () => {
        const material = new Material("glossy black", 0xFFFFFF);
        material.diffuseTexture = Texture.fromRgba(1, 1, rgbaOf([[0, 0, 0]]));
        const quarterLight = 64 / 255;
        const shading = uniformShading(QUAD_VERTICES, [1, 1, 1], [quarterLight, quarterLight * 2, 0]);
        const buffer = render(screenQuad(material), {}, shading);
        expect(buffer.rgbAt(1, 1)).toBe(0x408000);
    });

    test("an untextured shaded quad looks the same whether its highlight is split out or summed in", () => {
        const diffuse = new Float64Array([0.9, 0.2, 0.5, 0.4, 0.8, 0.1, 1.2, 0.3, 0.6, 0.1, 0.1, 0.1]);
        const specular = new Float64Array([0.3, 0.9, 0, 0, 0.4, 0.2, 0.5, 0.5, 0.5, 0, 0, 0]);
        const summed = diffuse.map((value, i) => value + specular[i]);
        const split = render(screenQuad(new Material("plain")), {}, {diffuseRgb: diffuse, specularRgb: specular, hasSpecular: true});
        const combined = render(screenQuad(new Material("plain")), {}, {diffuseRgb: summed, specularRgb: new Float64Array(summed.length), hasSpecular: false});
        for (let y = 0; y < HEIGHT; y++) {
            for (let x = 0; x < WIDTH; x++) expect(split.rgbAt(x, y)).toBe(combined.rgbAt(x, y));
        }
    });

    test("supersampling still samples the texture per subsample", () => {
        const material = new Material("checker", 0xFFFFFF);
        material.diffuseTexture = Texture.fromRgba(2, 2, rgbaOf([[255, 255, 255], [0, 0, 0], [0, 0, 0], [255, 255, 255]]));
        const buffer = render(screenQuad(material), {supersample: 2});
        expect(buffer.rgbAt(1, 1)).toBe(0xFFFFFF);
        expect(buffer.rgbAt(WIDTH - 2, 1)).toBe(0x000000);
        expect(buffer.rgbAt(1, HEIGHT - 2)).toBe(0x000000);
    });
});

function screenRectQuad(material: Material, x0: number, y0: number, x1: number, y1: number): Mesh {
    const builder = new MeshBuilder();
    const hw = WIDTH / 2, hh = HEIGHT / 2;
    const toView = (x: number, y: number) => Vec.alloc3(x - hw, hh - y, 1);
    builder.vertices.push(toView(x0, y1), toView(x1, y1), toView(x1, y0), toView(x0, y0));
    builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(1, 1), Vec.alloc2(0, 1));
    builder.triangles.push(Vec.alloc3(0, 2, 1), Vec.alloc3(0, 3, 2));
    builder.materials.push(material);
    builder.vertexMaterial.push(0, 0, 0, 0);
    builder.generateNormals();
    return new Mesh(builder);
}

describe("MeshRasterizer supersampling", () => {
    const red = new Material("red", 0xFF0000);

    test("a cell half covered horizontally blends toward black by default", () => {
        const buffer = render(screenRectQuad(red, 0, 0, 4.5, HEIGHT), {supersample: 2});
        expect(buffer.rgbAt(3, 1)).toBe(0xFF0000);
        expect(buffer.rgbAt(4, 1)).toBe(0x800000);
        expect(buffer.rgbAt(5, 1)).toBeUndefined();
    });

    test("uncovered subsamples take the configured background color", () => {
        const buffer = render(screenRectQuad(red, 0, 0, 4.5, HEIGHT), {supersample: 2, backgroundColor: 0x0000FF});
        expect(buffer.rgbAt(4, 1)).toBe(0x800080);
        expect(buffer.rgbAt(3, 1)).toBe(0xFF0000);
    });

    test("supersampleX and supersampleY act on their own axes", () => {
        const wide = render(screenRectQuad(red, 0, 0, WIDTH, 4.5), {supersample: 1, supersampleY: 4});
        expect(buffer(wide, 1, 3)).toBe(0xFF0000);
        expect(buffer(wide, 1, 4)).toBe(0x800000);
        expect(buffer(wide, 1, 5)).toBeUndefined();

        const tall = render(screenRectQuad(red, 0, 0, 4.25, HEIGHT), {supersample: 1, supersampleX: 4});
        expect(buffer(tall, 4, 1)).toBe(0x400000);
    });

    function buffer(screen: ScreenBuffer, x: number, y: number): number | undefined {
        return screen.rgbAt(x, y);
    }
});

describe("MeshRasterizer half-block cells", () => {
    const red = new Material("red", 0xFF0000);

    test("a quad ending mid-cell fills the top half and leaves the bottom half as background", () => {
        const screen = render(screenRectQuad(red, 0, 0, WIDTH, 4.5), {supersample: 1, halfBlock: true, backgroundColor: 0x0000FF});
        expect(screen.rgbAt(1, 3)).toBe(0xFF0000);
        expect(screen.splitRgbAt(1, 3)).toBeUndefined();
        expect(screen.splitRgbAt(1, 4)).toEqual([0xFF0000, undefined]);
        expect(screen.rgbAt(1, 5)).toBeUndefined();
        expect(screen.splitRgbAt(1, 5)).toBeUndefined();
    });

    test("each half still supersamples: a quarter-cell edge blends within the half", () => {
        const screen = render(screenRectQuad(red, 0, 0, WIDTH, 4.25), {supersample: 1, supersampleY: 2, halfBlock: true});
        expect(screen.splitRgbAt(1, 4)).toEqual([0x800000, undefined]);
    });

    test("half-block off reproduces whole-cell output", () => {
        const on = render(screenRectQuad(red, 0, 0, WIDTH, 4), {supersample: 1, halfBlock: true});
        const off = render(screenRectQuad(red, 0, 0, WIDTH, 4), {supersample: 1, halfBlock: false});
        for (let y = 0; y < HEIGHT; y++) {
            expect(on.rgbAt(1, y)).toBe(off.rgbAt(1, y));
        }
    });
});

describe("TextureStore", () => {
    test("uploads every level contiguously and describes them in the table", () => {
        const store = TextureStore.growable();
        const texture = Texture.fromRgba(4, 2, new Uint8Array(4 * 2 * 4).fill(255));
        const id = store.idOf(texture);
        expect(id).toBe(0);
        expect(store.idOf(texture)).toBe(0);
        expect(store.levelCountOf(id)).toBe(3);
        expect(store.baseTexelAreaOf(id)).toBe(8);
        expect(store.uploadedTexelCount).toBe(8 + 2 + 1);
        const descriptor = id * TextureStore.DESCRIPTOR_STRIDE;
        expect(Array.from(store.table.subarray(descriptor, descriptor + 1 + 3 * TextureStore.LEVEL_STRIDE))).toEqual([3, 0, 4, 2, 8, 2, 1, 10, 1, 1]);
    });

    test("a fixed-size store refuses textures it cannot fit", () => {
        const store = new TextureStore(new Int32Array(4), new Int32Array(TextureStore.DESCRIPTOR_STRIDE), FIXED_SIZE);
        const small = Texture.fromRgba(1, 1, new Uint8Array(4));
        const big = Texture.fromRgba(2, 2, new Uint8Array(16));
        expect(store.idOf(small)).toBe(0);
        expect(store.idOf(big)).toBe(TextureStore.NO_TEXTURE);
    });
});

describe("depth fade", () => {
    const red = new Material("red", 0xFF0000);
    test("Infinity disables the fade so distant surfaces keep their color", () => {
        const screen = render(screenQuad(red), {maxDepthFade: Number.POSITIVE_INFINITY});
        expect(screen.rgbAt(1, 1)).toBe(0xFF0000);
    });

    test("a finite fade distance darkens linearly with depth", () => {
        const screen = render(screenQuad(red), {maxDepthFade: 2});
        expect(screen.rgbAt(1, 1)).toBe(0x800000);
    });
});

describe("near-plane clipping", () => {
    const FOCAL = 10, CELL_RATIO = 2, BEHIND = -1, AHEAD = 5;
    const material = new Material("m", 0xFF0000);

    function spanningTriangle(zA: number, zB: number, zC: number, backFacing = false): Mesh {
        const builder = new MeshBuilder();
        builder.vertices.push(Vec.alloc3(-3, -2, zA), Vec.alloc3(3, -2, zB), Vec.alloc3(0, 3, zC));
        builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(0, 1));
        builder.triangles.push(backFacing ? Vec.alloc3(0, 1, 2) : Vec.alloc3(0, 2, 1));
        builder.materials.push(material);
        builder.vertexMaterial.push(0, 0, 0);
        builder.generateNormals();
        return new Mesh(builder);
    }

    function coveredCells(mesh: Mesh, faceCulling = FaceCulling.BackFaces): number {
        const screenSize = new ScreenSize();
        screenSize.x = WIDTH;
        screenSize.y = HEIGHT;
        const buffer = new ScreenBuffer();
        buffer.beginFrame({screenSize}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
        const rasterizer = new MeshRasterizer();
        beginFrame(rasterizer, buffer, config({textures: false}));
        rasterizer.addMesh(mesh, identityModelView, FOCAL, CELL_RATIO, 0xFFFFFF, null, faceCulling);
        rasterizer.endFrame();
        rasterizer.dispose();
        let count = 0;
        for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) if (buffer.rgbAt(x, y) !== undefined) count++;
        return count;
    }

    const depthCases: [string, number, number, number][] = [
        ["first corner behind", BEHIND, AHEAD, AHEAD],
        ["second corner behind", AHEAD, BEHIND, AHEAD],
        ["third corner behind", AHEAD, AHEAD, BEHIND],
        ["only the first corner ahead", AHEAD, BEHIND, BEHIND],
        ["only the second corner ahead", BEHIND, AHEAD, BEHIND],
        ["only the third corner ahead", BEHIND, BEHIND, AHEAD],
    ];

    test("a fully visible spanning triangle covers the screen and its back face is culled", () => {
        expect(coveredCells(spanningTriangle(AHEAD, AHEAD, AHEAD))).toBeGreaterThan(0);
        expect(coveredCells(spanningTriangle(AHEAD, AHEAD, AHEAD, BACK_FACING))).toBe(0);
    });

    for (const [name, zA, zB, zC] of depthCases) {
        test(`${name}: the clipped piece keeps its winding and still renders`, () => {
            expect(coveredCells(spanningTriangle(zA, zB, zC))).toBeGreaterThan(0);
            expect(coveredCells(spanningTriangle(zA, zB, zC, BACK_FACING))).toBe(0);
        });
    }
});

describe("face culling modes", () => {
    const FOCAL = 10, CELL_RATIO = 2;
    const material = new Material("m", 0xFF0000);

    function spanningTriangle(zA: number, zB: number, zC: number, backFacing: boolean): Mesh {
        const builder = new MeshBuilder();
        builder.vertices.push(Vec.alloc3(-3, -2, zA), Vec.alloc3(3, -2, zB), Vec.alloc3(0, 3, zC));
        builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(0, 1));
        builder.triangles.push(backFacing ? Vec.alloc3(0, 1, 2) : Vec.alloc3(0, 2, 1));
        builder.materials.push(material);
        builder.vertexMaterial.push(0, 0, 0);
        builder.generateNormals();
        return new Mesh(builder);
    }

    function render(mesh: Mesh, faceCulling?: FaceCulling): ScreenBuffer {
        const screenSize = new ScreenSize();
        screenSize.x = WIDTH;
        screenSize.y = HEIGHT;
        const buffer = new ScreenBuffer();
        buffer.beginFrame({screenSize}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
        const rasterizer = new MeshRasterizer();
        beginFrame(rasterizer, buffer, config({textures: false}));
        if (faceCulling === undefined) rasterizer.addMesh(mesh, identityModelView, FOCAL, CELL_RATIO, 0xFFFFFF);
        else rasterizer.addMesh(mesh, identityModelView, FOCAL, CELL_RATIO, 0xFFFFFF, null, faceCulling);
        rasterizer.endFrame();
        rasterizer.dispose();
        return buffer;
    }

    function cells(buffer: ScreenBuffer): (number | undefined)[] {
        const out: (number | undefined)[] = [];
        for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) out.push(buffer.rgbAt(x, y));
        return out;
    }

    test("a back face renders exactly like its front face when culling is off", () => {
        const front = cells(render(spanningTriangle(5, 5, 5, FRONT_FACING), FaceCulling.BackFaces));
        const back = cells(render(spanningTriangle(5, 5, 5, BACK_FACING), FaceCulling.None));
        expect(front.some(c => c !== undefined)).toBe(true);
        expect(back).toEqual(front);
    });

    test("a clipped back face renders when culling is off and stays culled when it is on", () => {
        const clippedBack = spanningTriangle(5, -1, 5, BACK_FACING);
        expect(cells(render(clippedBack, FaceCulling.BackFaces)).every(c => c === undefined)).toBe(true);
        expect(cells(render(clippedBack, FaceCulling.None))).toEqual(cells(render(spanningTriangle(5, -1, 5, FRONT_FACING), FaceCulling.BackFaces)));
    });

    test("the default keeps culling on", () => {
        expect(cells(render(spanningTriangle(5, 5, 5, BACK_FACING))).every(c => c === undefined)).toBe(true);
    });
});

describe("front face culling", () => {
    const FOCAL = 10, CELL_RATIO = 2;
    const material = new Material("m", 0xFF0000);

    function triangle(backFacing: boolean): Mesh {
        const builder = new MeshBuilder();
        builder.vertices.push(Vec.alloc3(-3, -2, 5), Vec.alloc3(3, -2, 5), Vec.alloc3(0, 3, 5));
        builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(0, 1));
        builder.triangles.push(backFacing ? Vec.alloc3(0, 1, 2) : Vec.alloc3(0, 2, 1));
        builder.materials.push(material);
        builder.vertexMaterial.push(0, 0, 0);
        builder.generateNormals();
        return new Mesh(builder);
    }

    function coveredCells(mesh: Mesh, faceCulling: FaceCulling): number {
        const screenSize = new ScreenSize();
        screenSize.x = WIDTH;
        screenSize.y = HEIGHT;
        const buffer = new ScreenBuffer();
        buffer.beginFrame({screenSize}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
        const rasterizer = new MeshRasterizer();
        beginFrame(rasterizer, buffer, config({textures: false}));
        rasterizer.addMesh(mesh, identityModelView, FOCAL, CELL_RATIO, 0xFFFFFF, null, faceCulling);
        rasterizer.endFrame();
        rasterizer.dispose();
        let count = 0;
        for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) if (buffer.rgbAt(x, y) !== undefined) count++;
        return count;
    }

    test("FrontFaces hides the front face and shows the back face", () => {
        expect(coveredCells(triangle(FRONT_FACING), FaceCulling.FrontFaces)).toBe(0);
        expect(coveredCells(triangle(BACK_FACING), FaceCulling.FrontFaces)).toBeGreaterThan(0);
    });

    test("BackFaces and None agree on which faces each mode shows", () => {
        const frontCells = coveredCells(triangle(FRONT_FACING), FaceCulling.BackFaces);
        expect(coveredCells(triangle(BACK_FACING), FaceCulling.BackFaces)).toBe(0);
        expect(coveredCells(triangle(FRONT_FACING), FaceCulling.None)).toBe(frontCells);
        expect(coveredCells(triangle(BACK_FACING), FaceCulling.None)).toBe(frontCells);
    });
});

import {describe, expect, test} from "../../../engine/testing/harness";
import {Vec} from "../../../engine/math/types/vec";
import {Color} from "../../../engine/rendering/color";
import {FaceCulling} from "../../../engine/rendering/3d/faceCulling";
import type {WorkerFactory} from "../../../engine/platform";
import type {VertexShading} from "../../../engine/rendering/3d/lighting";
import {Material} from "../../../engine/rendering/3d/material";
import {Mesh} from "../../../engine/rendering/3d/mesh";
import {MeshBuilder} from "../../../engine/rendering/3d/meshBuilder";
import {MeshRasterizer, TextureStore} from "../../../engine/rendering/3d/software";
import type {MeshRasterizerConfig} from "../../../engine/rendering/3d/software";
import {Texture} from "../../../engine/rendering/3d/texture";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {CellRenderSettings} from "../cellRenderSettings";
import {ScreenBuffer} from "../screenBuffer";
import {CellResolveTarget} from "./cellResolveTarget";
import type {CellResolveConfig} from "./cellResolveTarget";

const WIDTH = 8, HEIGHT = 8;
const RIGHT = WIDTH - 2, BOTTOM = HEIGHT - 2;
const OPAQUE = 255;
const FIXED_SIZE = false;
const FOCAL = 10, CELL_RATIO = 2;
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

type RenderConfig = MeshRasterizerConfig & CellResolveConfig;

const PLAIN: RenderConfig = {
    maxDepthFade: 1000, colorQuantMask: 0xFFFFFF, supersample: 1, workerCount: 0,
    threadTriangleThreshold: Number.MAX_SAFE_INTEGER, threadAreaThreshold: Number.POSITIVE_INFINITY, textures: true,
};

interface View {
    readonly focal?: number;
    readonly cellRatio?: number;
    readonly shading?: VertexShading;
    readonly faceCulling?: FaceCulling;
    readonly workers?: WorkerFactory;
}

function render(mesh: Mesh, config: Partial<RenderConfig> = {}, {focal, cellRatio = 1, shading, faceCulling, workers}: View = {}): ScreenBuffer {
    const buffer = new ScreenBuffer(), target = new CellResolveTarget(), rasterizer = new MeshRasterizer(workers);
    const frameConfig = {...PLAIN, ...config};
    buffer.beginFrame({screenSize: Object.assign(new ScreenSize(), {x: WIDTH, y: HEIGHT})}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
    target.begin(buffer, frameConfig);
    rasterizer.beginFrame(target, WIDTH, HEIGHT, frameConfig);
    rasterizer.addMesh(mesh, IDENTITY, focal, cellRatio, Color.hex("#ffffff"), shading ?? null, faceCulling);
    rasterizer.endFrame();
    rasterizer.dispose();
    return buffer;
}

function screenQuad(material: Material, right: number = WIDTH, bottom: number = HEIGHT): Mesh {
    const builder = new MeshBuilder();
    const cornerAt = (x: number, y: number) => Vec.alloc3(x - WIDTH / 2, HEIGHT / 2 - y, 1);
    builder.vertices.push(cornerAt(0, bottom), cornerAt(right, bottom), cornerAt(right, 0), cornerAt(0, 0));
    builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(1, 1), Vec.alloc2(0, 1));
    builder.triangles.push(Vec.alloc3(0, 2, 1), Vec.alloc3(0, 3, 2));
    builder.materials.push(material);
    builder.vertexMaterial.push(0, 0, 0, 0);
    builder.generateNormals();
    return new Mesh(builder);
}

function textureOf(size: number, ...texels: readonly (readonly number[])[]): Texture {
    return Texture.fromRgba(size, size, Uint8Array.from(texels.flatMap(([r, g, b, alpha = OPAQUE]) => [r, g, b, alpha])));
}

function textured(color: Color, texture: Texture): Mesh {
    return screenQuad(Object.assign(new Material("textured", color), {diffuseTexture: texture}));
}

function cornersOf(buffer: ScreenBuffer): (number | undefined)[] {
    return [buffer.rgbAt(1, 1), buffer.rgbAt(RIGHT, 1), buffer.rgbAt(1, BOTTOM), buffer.rgbAt(RIGHT, BOTTOM)];
}

function cellsOf(buffer: ScreenBuffer): (number | undefined)[] {
    return Array.from({length: WIDTH * HEIGHT}, (_, cell) => buffer.rgbAt(cell % WIDTH, Math.floor(cell / WIDTH)));
}

describe("MeshRasterizer textures", () => {
    const RGBW = textureOf(2, [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]);

    test("uv (0,1) is the top-left texel and uv (0,0) the bottom-left, matching obj convention", () => {
        expect(cornersOf(render(textured(Color.hex("#ffffff"), RGBW)))).toEqual([Color.hex("#ff0000"), Color.hex("#00ff00"), Color.hex("#0000ff"), Color.hex("#ffffff")]);
    });

    test("the texel is modulated by the material color, which fills the quad alone when textures are off", () => {
        expect(cornersOf(render(textured(Color.hex("#808080"), RGBW)))).toEqual([Color.hex("#800000"), Color.hex("#008000"), Color.hex("#000080"), Color.hex("#808080")]);
        expect(new Set(cellsOf(render(textured(Color.hex("#abcdef"), RGBW), {textures: false})))).toEqual(new Set([Color.hex("#abcdef")]));
    });

    test("texels with alpha below 128 are cut out and leave the background", () => {
        const cutout = textureOf(2, [255, 0, 0, 0], [0, 255, 0], [0, 0, 255, 128], [255, 255, 255, 127]);
        expect(cornersOf(render(textured(Color.hex("#ffffff"), cutout)))).toEqual([undefined, Color.hex("#00ff00"), Color.hex("#0000ff"), undefined]);
    });

    test("a vertex highlight is added on top of the texel instead of being tinted by it", () => {
        const quarterLight = 64 / OPAQUE;
        const shading = {diffuseRgb: new Float64Array(12).fill(1), specularRgb: Float64Array.from({length: 12}, (_, i) => [quarterLight, quarterLight * 2, 0][i % 3]), hasSpecular: true};
        expect(render(textured(Color.hex("#ffffff"), textureOf(1, [0, 0, 0])), {}, {shading}).rgbAt(1, 1)).toBe(Color.hex("#408000"));
    });

    test("an untextured shaded quad looks the same whether its highlight is split out or summed in", () => {
        const diffuseRgb = new Float64Array([0.9, 0.2, 0.5, 0.4, 0.8, 0.1, 1.2, 0.3, 0.6, 0.1, 0.1, 0.1]);
        const specularRgb = new Float64Array([0.3, 0.9, 0, 0, 0.4, 0.2, 0.5, 0.5, 0.5, 0, 0, 0]);
        const summed = {diffuseRgb: diffuseRgb.map((value, i) => value + specularRgb[i]), specularRgb: new Float64Array(12), hasSpecular: false};
        const quad = screenQuad(new Material("plain"));
        expect(cellsOf(render(quad, {}, {shading: {diffuseRgb, specularRgb, hasSpecular: true}}))).toEqual(cellsOf(render(quad, {}, {shading: summed})));
    });

    test("supersampling still samples the texture per subsample", () => {
        const checker = textureOf(2, [255, 255, 255], [0, 0, 0], [0, 0, 0], [255, 255, 255]);
        expect(cornersOf(render(textured(Color.hex("#ffffff"), checker), {supersample: 2}))).toEqual([Color.hex("#ffffff"), Color.hex("#000000"), Color.hex("#000000"), Color.hex("#ffffff")]);
    });
});

describe("MeshRasterizer edges and depth", () => {
    const red = new Material("red", Color.hex("#ff0000"));

    test("a cell partly covered blends with the background, black by default, each axis with its own subsamples", () => {
        const across = render(screenQuad(red, 4.5), {supersample: 2});
        expect([3, 4, 5].map(x => across.rgbAt(x, 1))).toEqual([Color.hex("#ff0000"), Color.hex("#800000"), undefined]);
        expect(render(screenQuad(red, 4.5), {supersample: 2, backgroundColor: Color.hex("#204060")}).rgbAt(4, 1)).toBe(Color.hex("#902030"));
        const down = render(screenQuad(red, WIDTH, 4.5), {supersample: 1, supersampleY: 4});
        expect([3, 4, 5].map(y => down.rgbAt(1, y))).toEqual([Color.hex("#ff0000"), Color.hex("#800000"), undefined]);
        expect(render(screenQuad(red, 4.25), {supersample: 1, supersampleX: 4}).rgbAt(4, 1)).toBe(Color.hex("#400000"));
    });

    test("with half blocks a quad ending mid-cell fills the top half and leaves the bottom half as background, and each half still supersamples", () => {
        const screen = render(screenQuad(red, WIDTH, 4.5), {halfBlock: true, backgroundColor: Color.hex("#0000ff")});
        expect([3, 4, 5].map(y => [screen.rgbAt(1, y), screen.splitRgbAt(1, y)])).toEqual([[Color.hex("#ff0000"), undefined], [undefined, [Color.hex("#ff0000"), undefined]], [undefined, undefined]]);
        expect(render(screenQuad(red, WIDTH, 4.25), {supersampleY: 2, halfBlock: true}).splitRgbAt(1, 4)).toEqual([Color.hex("#800000"), undefined]);
    });

    test("a frame is drawn whole without waiting for workers that have not started", () => {
        const neverStarting: WorkerFactory = {spawn: () => ({postMessage() {}, onMessage() {}, onError() {}, terminate() {}})};
        const quad = screenQuad(red, 4.5, 4.5), alone = render(quad, {supersample: 2});
        for (const workerCount of [1, 7]) {
            const pooled = render(quad, {supersample: 2, workerCount, threadTriangleThreshold: 0}, {workers: neverStarting});
            expect(cellsOf(pooled)).toEqual(cellsOf(alone));
        }
    });

    test("a finite fade distance darkens linearly with depth, an infinite one not at all", () => {
        expect(render(screenQuad(red), {maxDepthFade: 2}).rgbAt(1, 1)).toBe(Color.hex("#800000"));
        expect(render(screenQuad(red), {maxDepthFade: Number.POSITIVE_INFINITY}).rgbAt(1, 1)).toBe(Color.hex("#ff0000"));
    });
});

describe("MeshRasterizer face culling and near-plane clipping", () => {
    const BEHIND = -1, AHEAD = 5;

    function cells(winding: readonly [number, number, number], depths: readonly number[], faceCulling?: FaceCulling): (number | undefined)[] {
        const builder = new MeshBuilder();
        builder.vertices.push(Vec.alloc3(-3, -2, depths[0]), Vec.alloc3(3, -2, depths[1]), Vec.alloc3(0, 3, depths[2]));
        builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(0, 1));
        builder.triangles.push(Vec.alloc3(...winding));
        builder.materials.push(new Material("red", Color.hex("#ff0000")));
        builder.vertexMaterial.push(0, 0, 0);
        builder.generateNormals();
        return cellsOf(render(new Mesh(builder), {textures: false}, {focal: FOCAL, cellRatio: CELL_RATIO, faceCulling}));
    }

    const FRONT = [0, 2, 1] as const, BACK = [0, 1, 2] as const;
    const NOTHING = Array.from({length: WIDTH * HEIGHT}, () => undefined);

    test("whichever corners are behind the near plane, the clipped piece keeps its winding: each culling mode shows its faces and hides the others", () => {
        for (const depths of [
            [AHEAD, AHEAD, AHEAD],
            [BEHIND, AHEAD, AHEAD], [AHEAD, BEHIND, AHEAD], [AHEAD, AHEAD, BEHIND],
            [AHEAD, BEHIND, BEHIND], [BEHIND, AHEAD, BEHIND], [BEHIND, BEHIND, AHEAD],
        ]) {
            const shown = cells(FRONT, depths);
            expect(shown.some(cell => cell !== undefined)).toBe(true);
            expect(cells(BACK, depths)).toEqual(NOTHING);
            expect([cells(FRONT, depths, FaceCulling.BackFaces), cells(BACK, depths, FaceCulling.BackFaces)]).toEqual([shown, NOTHING]);
            expect([cells(FRONT, depths, FaceCulling.FrontFaces), cells(BACK, depths, FaceCulling.FrontFaces)]).toEqual([NOTHING, shown]);
            expect([cells(FRONT, depths, FaceCulling.None), cells(BACK, depths, FaceCulling.None)]).toEqual([shown, shown]);
        }
    });
});

describe("TextureStore", () => {
    test("uploads every level contiguously and describes them in the table", () => {
        const store = TextureStore.growable();
        const texture = Texture.fromRgba(4, 2, new Uint8Array(4 * 2 * 4).fill(OPAQUE));
        expect([store.idOf(texture), store.idOf(texture), store.levelCountOf(0), store.baseTexelAreaOf(0), store.texels.length]).toEqual([0, 0, 3, 8, 8 + 2 + 1]);
        expect(Array.from(store.table.subarray(0, 1 + 3 * TextureStore.LEVEL_STRIDE))).toEqual([3, 0, 4, 2, 8, 2, 1, 10, 1, 1]);
    });

    test("a fixed-size store refuses textures it cannot fit", () => {
        const store = new TextureStore(new Int32Array(4), new Int32Array(TextureStore.DESCRIPTOR_STRIDE), FIXED_SIZE);
        expect([store.idOf(Texture.fromRgba(1, 1, new Uint8Array(4))), store.idOf(Texture.fromRgba(2, 2, new Uint8Array(16)))]).toEqual([0, TextureStore.NO_TEXTURE]);
    });
});

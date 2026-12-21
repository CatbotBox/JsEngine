import {describe, expect, test} from "../../../../engine/testing/harness";
import {CHANNEL_MAX} from "../../../../engine/rendering/packedRgb";
import {GPU_SHADER_STAGE} from "../../gpuTypes";
import {wgslFloat} from "../../shaders/wgsl";
import * as reference from "../../testing/uiGpuReferenceRaster";
import {
    capsuleCoverage,
    colorAt,
    coverageAt,
    coverageOf,
    glyphTexel,
    highHalf,
    imageTexel,
    lowHalf,
    roundedRectDistance,
    segmentDistance,
    shapeCoverage,
    tintedTexel,
    worldViewTexel,
} from "../../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance, UiGpuLineEnds, UiGpuPoint} from "../../testing/uiGpuReferenceRaster";
import {
    UI_GPU_ALL_EDGES,
    UI_GPU_ATLAS_ORIGIN_WORD,
    UI_GPU_CLIP_LEFT_TOP_WORD,
    UI_GPU_CLIP_RIGHT_BOTTOM_WORD,
    UI_GPU_COLOR_WORD,
    UI_GPU_EDGE_BOTTOM,
    UI_GPU_EDGE_LEFT,
    UI_GPU_EDGE_RIGHT,
    UI_GPU_EDGE_TOP,
    UI_GPU_FILL,
    UI_GPU_GLYPH,
    UI_GPU_IMAGE,
    UI_GPU_INNER_RADIUS_WORD,
    UI_GPU_INSTANCE_BYTES,
    UI_GPU_INSTANCE_WORDS,
    UI_GPU_KIND_AND_EDGES_WORD,
    UI_GPU_KIND_BITS,
    UI_GPU_KIND_MASK,
    UI_GPU_LINE,
    UI_GPU_LINE_END_X_WORD,
    UI_GPU_LINE_END_Y_WORD,
    UI_GPU_LINE_START_X_WORD,
    UI_GPU_LINE_START_Y_WORD,
    UI_GPU_LINE_WIDTH_WORD,
    UI_GPU_OUTER_RADIUS_WORD,
    UI_GPU_OUTLINE,
    UI_GPU_RECT_LEFT_TOP_WORD,
    UI_GPU_RECT_RIGHT_BOTTOM_WORD,
    UI_GPU_ROUNDED_FILL,
    UI_GPU_TEXTURE_SIZE_WORD,
    UI_GPU_THICKNESS_WORD,
    UI_GPU_WORLD_VIEW,
} from "../uiGpuInstances";
import {
    UI_GPU_BIND_GROUP,
    UI_GPU_FRAME_BINDING,
    UI_GPU_FRAME_FLOATS,
    UI_GPU_FRAMEBUFFER_HEIGHT_OFFSET,
    UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_X_OFFSET,
    UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_Y_OFFSET,
    UI_GPU_FRAMEBUFFER_WIDTH_OFFSET,
    UI_GPU_GLYPH_ATLAS_BINDING,
    UI_GPU_HALF_PIXEL,
    UI_GPU_HALF_WORD_BITS,
    UI_GPU_IMAGE_TEXTURE_BINDING,
    UI_GPU_INSTANCES_BINDING,
    UI_GPU_TEXTURE_BIND_GROUP,
    uiGpuBindGroupLayout,
    uiGpuDrawShader,
    uiGpuTextureBindGroupLayout,
} from "./uiGpuDrawShader";

const HELPERS = [
    "lowHalf", "highHalf", "roundedRectDistance", "coverageOf", "innerRectOf", "shapeCoverage", "segmentDistance", "capsuleCoverage", "glyphTexel", "coverageAt", "imageTexel", "worldViewTexel",
    "tintedTexel", "colorAt",
];
const VEC2_FLOATS = 2;
const NEGATIVE_LOW = -7, NEGATIVE_HIGH = -32768, POSITIVE_HIGH = 32767;
const HALF_WORD_MASK = 0xFFFF;
const RECT = {left: 3, top: 5, right: 23, bottom: 21};
const RADIUS_PX = 4;
const THICKNESS_PX = 2;
const COVERED = 1, UNCOVERED = 0;
const CENTRE = 0.5;
const NO_RADIUS = 0;
const SHADER_CODE = uiGpuDrawShader().code;
const NO_ATLAS_ORIGIN: UiGpuPoint = {x: 0, y: 0};
const ATLAS_ORIGIN: UiGpuPoint = {x: 7, y: 2};
const ATLAS_SIDE_PX = 64;
const PROBE = {x: 9, y: 13};
const HALF_COVERED_TEXEL = 128;
const NO_TEXTURE_SIZE: UiGpuPoint = {x: 0, y: 0};
const IMAGE_SIZE: UiGpuPoint = {x: 3, y: 2};
const IMAGE_RECT = {left: 10, top: 20, right: 16, bottom: 28};
const IMAGE_COLUMNS = [0, 0, 1, 1, 2, 2];
const IMAGE_ROWS = [0, 0, 0, 0, 1, 1, 1, 1];
const TEXEL_BYTE = 200, TINT_BYTE = 128, TINTED_BYTE = 100;
const HALF_OPACITY = 0.5;
const OPAQUE = 1;
const RGBA_BYTES = 4;
const ALPHA_BYTE = 3;
const NO_LINE_ENDS: UiGpuLineEnds = {startX: 0, startY: 0, endX: 0, endY: 0};
const LINE_ROW_CENTRE = 10.5;
const LINE_FROM_CENTRE = 4.5, LINE_TO_CENTRE = 12.5;
const EVEN_LINE_ROW_EDGE = 11;
const THIN_BRUSH_PX = 1, EVEN_BRUSH_PX = 2, ODD_BRUSH_PX = 3;
const PIXELS_PAST_THE_END = 2;
const DIAGONAL_END = 20.5;
const POINT = {x: 30.5, y: 7.5};
const LINE_RECT = {left: 0, top: 0, right: 40, bottom: 30};
const VIEW_RECT = {left: 16, top: 8, right: 24, bottom: 12};
const VIEW_FRAME_SIZE: UiGpuPoint = {x: 8, y: 4};
const VIEW_BITMAP_SIZE: UiGpuPoint = {x: 16, y: 8};
const VIEW_PIXEL_SCALE = 2;
const QUARTER = 0.25;
const KINDS = 7;

function fieldsOf(code: string, struct: string): string[] {
    const body = new RegExp(`struct ${struct} \\{([^}]*)\\}`).exec(code)?.[1] ?? "";
    return [...body.matchAll(/(\w+):/g)].map(match => match[1]);
}

function typesOf(code: string, struct: string): string[] {
    const body = new RegExp(`struct ${struct} \\{([^}]*)\\}`).exec(code)?.[1] ?? "";
    return [...body.matchAll(/\w+: (\w+),/g)].map(match => match[1]);
}

function instance(kind: number, outerRadiusPx: number, innerRadiusPx: number = NO_RADIUS, edges: number = UI_GPU_ALL_EDGES): DecodedUiGpuInstance {
    return {
        kind, edges, rect: RECT, clip: RECT, color: {r: 1, g: 1, b: 1, a: 1}, thicknessPx: THICKNESS_PX, outerRadiusPx, innerRadiusPx, atlasOrigin: NO_ATLAS_ORIGIN, textureSize: NO_TEXTURE_SIZE,
        lineEnds: NO_LINE_ENDS, lineWidthPx: NO_RADIUS,
    };
}

function coverageGrid(shape: DecodedUiGpuInstance): number[][] {
    return Array.from({length: RECT.bottom - RECT.top}, (_, row) => Array.from({length: RECT.right - RECT.left}, (__, column) =>
        shapeCoverage(shape, RECT.left + column + CENTRE, RECT.top + row + CENTRE)));
}

function insideCornerSquare(column: number, row: number, reachPx: number): boolean {
    const width = RECT.right - RECT.left, height = RECT.bottom - RECT.top;
    return (column < reachPx || column >= width - reachPx) && (row < reachPx || row >= height - reachPx);
}

describe("the UI draw shader", () => {
    test("declares its layout's bindings: the frame uniform for both stages, the instances as read-only storage for the vertex stage and the glyph atlas for the fragment stage", () => {
        const code = SHADER_CODE;
        expect([...uiGpuBindGroupLayout().entries].map(entry => [entry.binding, entry.visibility, entry.buffer?.type, entry.texture?.sampleType])).toEqual([
            [UI_GPU_FRAME_BINDING, GPU_SHADER_STAGE.VERTEX | GPU_SHADER_STAGE.FRAGMENT, "uniform", undefined],
            [UI_GPU_INSTANCES_BINDING, GPU_SHADER_STAGE.VERTEX, "read-only-storage", undefined],
            [UI_GPU_GLYPH_ATLAS_BINDING, GPU_SHADER_STAGE.FRAGMENT, undefined, "float"],
        ]);
        expect(code.includes(`@group(${UI_GPU_BIND_GROUP}) @binding(${UI_GPU_FRAME_BINDING}) var<uniform> frame: UiFrame;`)).toBe(true);
        expect(code.includes(`@group(${UI_GPU_BIND_GROUP}) @binding(${UI_GPU_INSTANCES_BINDING}) var<storage, read> instances: array<UiInstance>;`)).toBe(true);
        expect(code.includes(`@group(${UI_GPU_BIND_GROUP}) @binding(${UI_GPU_GLYPH_ATLAS_BINDING}) var glyphAtlas: texture_2d<f32>;`)).toBe(true);
        expect(code.includes("textureLoad(glyphAtlas,")).toBe(true);
        expect(code.includes("textureSample")).toBe(false);
    });

    test("declares the image texture alone in its own group for the fragment stage, loaded texel by texel like the glyph atlas", () => {
        const code = SHADER_CODE;
        expect([...uiGpuTextureBindGroupLayout().entries].map(entry => [entry.binding, entry.visibility, entry.texture?.sampleType, entry.texture?.viewDimension])).toEqual([
            [UI_GPU_IMAGE_TEXTURE_BINDING, GPU_SHADER_STAGE.FRAGMENT, "float", "2d"],
        ]);
        expect(UI_GPU_TEXTURE_BIND_GROUP).not.toBe(UI_GPU_BIND_GROUP);
        expect(code.includes(`@group(${UI_GPU_TEXTURE_BIND_GROUP}) @binding(${UI_GPU_IMAGE_TEXTURE_BINDING}) var imageTexture: texture_2d<f32>;`)).toBe(true);
        expect(code.includes("textureLoad(imageTexture,")).toBe(true);
    });

    test("the instance struct lists one 4-byte field per word at the offsets the packing writes, 48 bytes in all", () => {
        const fields = fieldsOf(SHADER_CODE, "UiInstance");
        expect(fields.length).toBe(UI_GPU_INSTANCE_WORDS);
        expect(UI_GPU_INSTANCE_BYTES).toBe(48);
        expect(typesOf(SHADER_CODE, "UiInstance").every(type => type === "u32" || type === "f32")).toBe(true);
        expect([
            fields.indexOf("rectLeftTop"), fields.indexOf("rectRightBottom"), fields.indexOf("clipLeftTop"), fields.indexOf("clipRightBottom"), fields.indexOf("color"),
            fields.indexOf("kindAndEdges"), fields.indexOf("thicknessPx"), fields.indexOf("outerRadiusPx"), fields.indexOf("innerRadiusPx"), fields.indexOf("atlasOrigin"),
            fields.indexOf("textureSize"), fields.indexOf("lineWidthPx"),
        ]).toEqual([
            UI_GPU_RECT_LEFT_TOP_WORD, UI_GPU_RECT_RIGHT_BOTTOM_WORD, UI_GPU_CLIP_LEFT_TOP_WORD, UI_GPU_CLIP_RIGHT_BOTTOM_WORD, UI_GPU_COLOR_WORD,
            UI_GPU_KIND_AND_EDGES_WORD, UI_GPU_THICKNESS_WORD, UI_GPU_OUTER_RADIUS_WORD, UI_GPU_INNER_RADIUS_WORD, UI_GPU_ATLAS_ORIGIN_WORD,
            UI_GPU_TEXTURE_SIZE_WORD, UI_GPU_LINE_WIDTH_WORD,
        ]);
        expect(typesOf(SHADER_CODE, "UiInstance")[UI_GPU_OUTER_RADIUS_WORD]).toBe("f32");
        expect(typesOf(SHADER_CODE, "UiInstance")[UI_GPU_INNER_RADIUS_WORD]).toBe("f32");
        expect(typesOf(SHADER_CODE, "UiInstance")[UI_GPU_LINE_WIDTH_WORD]).toBe("f32");
    });

    test("a line reads its start from the two float words, its end from the bits of the next two and its capsule width from the last, as the packing writes them", () => {
        expect([UI_GPU_LINE_START_X_WORD, UI_GPU_LINE_START_Y_WORD, UI_GPU_LINE_END_X_WORD, UI_GPU_LINE_END_Y_WORD]).toEqual([
            UI_GPU_OUTER_RADIUS_WORD, UI_GPU_INNER_RADIUS_WORD, UI_GPU_ATLAS_ORIGIN_WORD, UI_GPU_TEXTURE_SIZE_WORD,
        ]);
        expect(SHADER_CODE.includes("return vec4f(instance.outerRadiusPx, instance.innerRadiusPx, bitcast<f32>(instance.atlasOrigin), bitcast<f32>(instance.textureSize));")).toBe(true);
        expect(SHADER_CODE.includes("return capsuleCoverage(px, shaded.lineEnds, shaded.lineWidthPx);")).toBe(true);
    });

    test("the frame uniform holds the framebuffer size, then the framebuffer pixels per canvas pixel, at the offsets the pass writes", () => {
        expect(fieldsOf(SHADER_CODE, "UiFrame")).toEqual(["framebufferSizePx", "framebufferPxPerCanvasPx"]);
        expect([UI_GPU_FRAMEBUFFER_WIDTH_OFFSET, UI_GPU_FRAMEBUFFER_HEIGHT_OFFSET, UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_X_OFFSET, UI_GPU_FRAMEBUFFER_PX_PER_CANVAS_PX_Y_OFFSET])
            .toEqual([0, 1, VEC2_FLOATS, VEC2_FLOATS + 1]);
        expect(UI_GPU_FRAME_FLOATS).toBe(2 * VEC2_FLOATS);
    });

    test("takes its kinds, edge bits, kind field width and half-pixel constants from the TypeScript side", () => {
        const code = SHADER_CODE;
        for (const [name, value] of Object.entries({UI_GPU_FILL, UI_GPU_ROUNDED_FILL, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_LINE, UI_GPU_WORLD_VIEW, UI_GPU_KIND_BITS, UI_GPU_KIND_MASK, UI_GPU_EDGE_LEFT, UI_GPU_EDGE_TOP, UI_GPU_EDGE_RIGHT, UI_GPU_EDGE_BOTTOM})) {
            expect(code.includes(`const ${name}: u32 = ${value}u;`)).toBe(true);
        }
        expect(code.includes(`const HALF_PIXEL: f32 = ${wgslFloat(UI_GPU_HALF_PIXEL)};`)).toBe(true);
        expect(code.includes(`const HALF_WORD_BITS: u32 = ${UI_GPU_HALF_WORD_BITS}u;`)).toBe(true);
        expect(code.includes(`const CHANNEL_MAX: f32 = ${wgslFloat(CHANNEL_MAX)};`)).toBe(true);
        expect(new Set([UI_GPU_FILL, UI_GPU_ROUNDED_FILL, UI_GPU_OUTLINE, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_LINE, UI_GPU_WORLD_VIEW]).size).toBe(KINDS);
        expect(code.includes("{{") || code.includes("${")).toBe(false);
    });

    test("each WGSL helper has a TypeScript twin of the same name in the reference rasteriser", () => {
        for (const helper of HELPERS) expect(SHADER_CODE.includes(`fn ${helper}(`)).toBe(true);
        expect(HELPERS.filter(helper => typeof (reference as Record<string, unknown>)[helper] !== "function")).toEqual([]);
    });
});

describe("the UI draw shader's reference maths", () => {
    test("16-bit halves sign-extend like WGSL's arithmetic shift", () => {
        const word = (NEGATIVE_LOW & HALF_WORD_MASK) | (NEGATIVE_HIGH << UI_GPU_HALF_WORD_BITS);
        expect([lowHalf(word), highHalf(word)]).toEqual([NEGATIVE_LOW, NEGATIVE_HIGH]);
        expect(highHalf(POSITIVE_HIGH << UI_GPU_HALF_WORD_BITS)).toBe(POSITIVE_HIGH);
    });

    test("pixel centres on a straight edge are a half pixel inside or out, so they are fully covered or not at all", () => {
        expect(coverageOf(roundedRectDistance(RECT.left + CENTRE, RECT.top + RADIUS_PX + CENTRE, RECT, RADIUS_PX))).toBe(COVERED);
        expect(coverageOf(roundedRectDistance(RECT.left - CENTRE, RECT.top + RADIUS_PX + CENTRE, RECT, RADIUS_PX))).toBe(UNCOVERED);
        expect(coverageOf(roundedRectDistance(RECT.right - CENTRE, RECT.bottom - RADIUS_PX - CENTRE, RECT, RADIUS_PX))).toBe(COVERED);
        expect(coverageOf(roundedRectDistance(RECT.right + CENTRE, RECT.bottom - RADIUS_PX - CENTRE, RECT, RADIUS_PX))).toBe(UNCOVERED);
    });

    test("a rounded fill or outline covers whole pixels everywhere but inside its corner squares, where the curve is anti-aliased", () => {
        for (const shape of [instance(UI_GPU_ROUNDED_FILL, RADIUS_PX), instance(UI_GPU_OUTLINE, RADIUS_PX, RADIUS_PX - THICKNESS_PX)]) {
            const grid = coverageGrid(shape);
            const partial = grid.flatMap((row, y) => row.flatMap((coverage, x) => coverage > UNCOVERED && coverage < COVERED ? [[x, y]] : []));
            expect(partial.length).toBeGreaterThan(0);
            expect(partial.every(([x, y]) => insideCornerSquare(x, y, RADIUS_PX))).toBe(true);
        }
    });

    test("a square outline covers its edges' thickness on the edges it has and nothing inside, and a square fill covers everything", () => {
        const ring = coverageGrid(instance(UI_GPU_OUTLINE, NO_RADIUS));
        expect(ring.flat().every(coverage => coverage === COVERED || coverage === UNCOVERED)).toBe(true);
        expect(ring.map(row => row.join("")).filter((_, y) => y === 0 || y === THICKNESS_PX)).toEqual([
            "1".repeat(RECT.right - RECT.left),
            "11" + "0".repeat(RECT.right - RECT.left - 2 * THICKNESS_PX) + "11",
        ]);
        const topOnly = coverageGrid(instance(UI_GPU_OUTLINE, NO_RADIUS, NO_RADIUS, UI_GPU_EDGE_TOP));
        expect(topOnly.map(row => row.every(coverage => coverage === COVERED))).toEqual(topOnly.map((_, y) => y < THICKNESS_PX));
        expect(coverageGrid(instance(UI_GPU_FILL, NO_RADIUS)).flat().every(coverage => coverage === COVERED)).toBe(true);
    });

    test("a glyph reads the atlas texel at its origin plus the pixel's whole-pixel offset into its rect, one texel per pixel", () => {
        const texels = new Uint8Array(ATLAS_SIDE_PX * ATLAS_SIDE_PX);
        const texel = glyphTexel(PROBE.x + CENTRE, PROBE.y + CENTRE, RECT, ATLAS_ORIGIN);
        expect(texel).toEqual({x: ATLAS_ORIGIN.x + PROBE.x - RECT.left, y: ATLAS_ORIGIN.y + PROBE.y - RECT.top});
        texels[texel.y * ATLAS_SIDE_PX + texel.x] = HALF_COVERED_TEXEL;
        const glyph = {...instance(UI_GPU_GLYPH, NO_RADIUS), atlasOrigin: ATLAS_ORIGIN};
        expect(coverageAt(glyph, PROBE.x + CENTRE, PROBE.y + CENTRE, {sidePx: ATLAS_SIDE_PX, texels})).toBe(HALF_COVERED_TEXEL / CHANNEL_MAX);
        expect(coverageAt(glyph, PROBE.x + 1 + CENTRE, PROBE.y + CENTRE, {sidePx: ATLAS_SIDE_PX, texels})).toBe(UNCOVERED);
        expect(coverageAt(instance(UI_GPU_FILL, NO_RADIUS), PROBE.x + CENTRE, PROBE.y + CENTRE, {sidePx: ATLAS_SIDE_PX, texels})).toBe(COVERED);
    });

    test("an image picks the texel its whole-pixel offset lands on when stretched over its rect, as the CPU image pass steps its columns and rows", () => {
        const columns = Array.from({length: IMAGE_RECT.right - IMAGE_RECT.left}, (_, column) => imageTexel(IMAGE_RECT.left + column + CENTRE, IMAGE_RECT.top + CENTRE, IMAGE_RECT, IMAGE_SIZE).x);
        const rows = Array.from({length: IMAGE_RECT.bottom - IMAGE_RECT.top}, (_, row) => imageTexel(IMAGE_RECT.left + CENTRE, IMAGE_RECT.top + row + CENTRE, IMAGE_RECT, IMAGE_SIZE).y);
        expect([columns, rows]).toEqual([IMAGE_COLUMNS, IMAGE_ROWS]);
        expect(columns).toEqual(columns.map((_, column) => Math.floor(column * IMAGE_SIZE.x / (IMAGE_RECT.right - IMAGE_RECT.left))));
    });

    test("an image's tint scales each texel channel rounded to a byte, and its opacity scales the texel's alpha", () => {
        const tinted = tintedTexel({r: TEXEL_BYTE / CHANNEL_MAX, g: TEXEL_BYTE / CHANNEL_MAX, b: 0, a: OPAQUE}, {r: TINT_BYTE / CHANNEL_MAX, g: OPAQUE, b: OPAQUE, a: HALF_OPACITY});
        expect([tinted.r * CHANNEL_MAX, tinted.g * CHANNEL_MAX, tinted.b, tinted.a]).toEqual([TINTED_BYTE, TEXEL_BYTE, 0, HALF_OPACITY]);
        expect(TINTED_BYTE).toBe(Math.round(TEXEL_BYTE * TINT_BYTE / CHANNEL_MAX));
        const rgba = new Uint8Array(IMAGE_SIZE.x * IMAGE_SIZE.y * RGBA_BYTES);
        rgba[(IMAGE_SIZE.x + 1) * RGBA_BYTES] = TEXEL_BYTE;
        rgba[(IMAGE_SIZE.x + 1) * RGBA_BYTES + ALPHA_BYTE] = CHANNEL_MAX;
        const image = {...instance(UI_GPU_IMAGE, NO_RADIUS), rect: IMAGE_RECT, clip: IMAGE_RECT, textureSize: IMAGE_SIZE};
        const texture = {sizeX: IMAGE_SIZE.x, sizeY: IMAGE_SIZE.y, rgba};
        const atlas = {sidePx: ATLAS_SIDE_PX, texels: new Uint8Array(ATLAS_SIDE_PX * ATLAS_SIDE_PX)};
        const lastRow = IMAGE_RECT.bottom - CENTRE;
        expect(colorAt(image, IMAGE_RECT.left + IMAGE_COLUMNS.indexOf(1) + CENTRE, lastRow, atlas, texture)).toEqual({r: TEXEL_BYTE / CHANNEL_MAX, g: 0, b: 0, a: OPAQUE});
        expect(colorAt(image, IMAGE_RECT.left + CENTRE, lastRow, atlas, texture).a).toBe(0);
        expect(colorAt(image, IMAGE_RECT.left + CENTRE, lastRow, atlas, undefined).a).toBe(0);
        expect(colorAt(instance(UI_GPU_FILL, NO_RADIUS), PROBE.x + CENTRE, PROBE.y + CENTRE, atlas, undefined)).toEqual({r: 1, g: 1, b: 1, a: COVERED});
    });

    test("a world view reads its frame's texel at the pixel's offset over its rect as the CPU world view repeats each frame pixel over its pixel scale, clamped to the texture", () => {
        const scaled = {left: VIEW_RECT.left, top: VIEW_RECT.top, right: VIEW_RECT.left + VIEW_FRAME_SIZE.x * VIEW_PIXEL_SCALE, bottom: VIEW_RECT.top + VIEW_FRAME_SIZE.y * VIEW_PIXEL_SCALE};
        const columns = Array.from({length: scaled.right - scaled.left}, (_, column) => worldViewTexel(scaled.left + column + CENTRE, scaled.top + CENTRE, scaled, VIEW_FRAME_SIZE).x);
        expect(columns).toEqual(columns.map((_, column) => Math.floor(column / VIEW_PIXEL_SCALE)));
        expect([worldViewTexel(VIEW_RECT.left - 1, VIEW_RECT.bottom + 1, VIEW_RECT, VIEW_FRAME_SIZE), worldViewTexel(VIEW_RECT.right + 1, VIEW_RECT.top - 1, VIEW_RECT, VIEW_FRAME_SIZE)]).toEqual([
            {x: 0, y: VIEW_FRAME_SIZE.y - 1}, {x: VIEW_FRAME_SIZE.x - 1, y: 0},
        ]);
    });

    test("a world view's bitmap larger than its frame shows its finer texels where the canvas has finer pixels than the framebuffer", () => {
        expect([QUARTER, CENTRE + QUARTER].map(offset => worldViewTexel(VIEW_RECT.left + offset, VIEW_RECT.top + offset, VIEW_RECT, VIEW_BITMAP_SIZE))).toEqual([{x: 0, y: 0}, {x: 1, y: 1}]);
        expect(worldViewTexel(VIEW_RECT.right - QUARTER, VIEW_RECT.bottom - QUARTER, VIEW_RECT, VIEW_BITMAP_SIZE)).toEqual({x: VIEW_BITMAP_SIZE.x - 1, y: VIEW_BITMAP_SIZE.y - 1});
    });

    test("a world view's colour is its texel's, opaque whatever the texel's alpha, and nothing without a texture", () => {
        const rgba = new Uint8Array(VIEW_FRAME_SIZE.x * VIEW_FRAME_SIZE.y * RGBA_BYTES);
        rgba[(VIEW_FRAME_SIZE.x + 1) * RGBA_BYTES] = TEXEL_BYTE;
        const view = {...instance(UI_GPU_WORLD_VIEW, NO_RADIUS), rect: VIEW_RECT, clip: VIEW_RECT, textureSize: VIEW_FRAME_SIZE};
        const texture = {sizeX: VIEW_FRAME_SIZE.x, sizeY: VIEW_FRAME_SIZE.y, rgba};
        const atlas = {sidePx: ATLAS_SIDE_PX, texels: new Uint8Array(ATLAS_SIDE_PX * ATLAS_SIDE_PX)};
        expect(colorAt(view, VIEW_RECT.left + 1 + CENTRE, VIEW_RECT.top + 1 + CENTRE, atlas, texture)).toEqual({r: TEXEL_BYTE / CHANNEL_MAX, g: 0, b: 0, a: OPAQUE});
        expect(colorAt(view, VIEW_RECT.left + CENTRE, VIEW_RECT.top + CENTRE, atlas, undefined).a).toBe(0);
    });

    test("a line one pixel wide between pixel centres covers its row from end to end and nothing beside or past it", () => {
        const ends = {startX: LINE_FROM_CENTRE, startY: LINE_ROW_CENTRE, endX: LINE_TO_CENTRE, endY: LINE_ROW_CENTRE};
        const row = (y: number) => Array.from({length: LINE_TO_CENTRE + PIXELS_PAST_THE_END}, (_, x) => capsuleCoverage(x + CENTRE, y, ends, THIN_BRUSH_PX));
        expect(row(LINE_ROW_CENTRE)).toEqual(row(LINE_ROW_CENTRE).map((_, x) => x + CENTRE >= LINE_FROM_CENTRE && x + CENTRE <= LINE_TO_CENTRE ? COVERED : UNCOVERED));
        expect([row(LINE_ROW_CENTRE - 1), row(LINE_ROW_CENTRE + 1)].flat().every(coverage => coverage === UNCOVERED)).toBe(true);
    });

    test("an even brush centred on a pixel edge covers the rows on both sides of it fully, an odd one its own row and the rows its half-width reaches", () => {
        const even = {startX: LINE_FROM_CENTRE, startY: EVEN_LINE_ROW_EDGE, endX: LINE_TO_CENTRE, endY: EVEN_LINE_ROW_EDGE};
        expect([-2, -1, 0, 1].map(row => capsuleCoverage(LINE_FROM_CENTRE + 1, EVEN_LINE_ROW_EDGE + row + CENTRE, even, EVEN_BRUSH_PX))).toEqual([UNCOVERED, COVERED, COVERED, UNCOVERED]);
        const odd = {startX: LINE_FROM_CENTRE, startY: LINE_ROW_CENTRE, endX: LINE_TO_CENTRE, endY: LINE_ROW_CENTRE};
        expect([-2, -1, 0, 1, 2].map(row => capsuleCoverage(LINE_FROM_CENTRE + 1, LINE_ROW_CENTRE + row, odd, ODD_BRUSH_PX))).toEqual([UNCOVERED, COVERED, COVERED, COVERED, UNCOVERED]);
    });

    test("a slanted line's edge pixels are partly covered, its round caps soften past its ends, and a line of no length is a dot", () => {
        const diagonal = {startX: LINE_FROM_CENTRE, startY: LINE_FROM_CENTRE, endX: DIAGONAL_END, endY: DIAGONAL_END};
        const coverages = Array.from({length: LINE_RECT.bottom}, (_, y) => Array.from({length: LINE_RECT.right}, (__, x) => capsuleCoverage(x + CENTRE, y + CENTRE, diagonal, ODD_BRUSH_PX))).flat();
        expect(coverages.some(coverage => coverage > UNCOVERED && coverage < COVERED)).toBe(true);
        expect(capsuleCoverage(DIAGONAL_END, DIAGONAL_END, diagonal, ODD_BRUSH_PX)).toBe(COVERED);
        expect(capsuleCoverage(DIAGONAL_END + ODD_BRUSH_PX, DIAGONAL_END, diagonal, ODD_BRUSH_PX)).toBe(UNCOVERED);
        expect(segmentDistance(DIAGONAL_END + 1, DIAGONAL_END, diagonal)).toBe(1);
        const dot = {startX: POINT.x, startY: POINT.y, endX: POINT.x, endY: POINT.y};
        expect([segmentDistance(POINT.x, POINT.y, dot), capsuleCoverage(POINT.x, POINT.y, dot, THIN_BRUSH_PX), capsuleCoverage(POINT.x + 1, POINT.y, dot, THIN_BRUSH_PX)]).toEqual([0, COVERED, UNCOVERED]);
    });

    test("a line instance's coverage is its capsule's, in its colour, and other kinds ignore the line ends", () => {
        const ends = {startX: LINE_FROM_CENTRE, startY: LINE_ROW_CENTRE, endX: LINE_TO_CENTRE, endY: LINE_ROW_CENTRE};
        const line = {...instance(UI_GPU_LINE, NO_RADIUS), rect: LINE_RECT, clip: LINE_RECT, thicknessPx: THICKNESS_PX, lineEnds: ends, lineWidthPx: THIN_BRUSH_PX};
        const atlas = {sidePx: ATLAS_SIDE_PX, texels: new Uint8Array(ATLAS_SIDE_PX * ATLAS_SIDE_PX)};
        expect([coverageAt(line, LINE_FROM_CENTRE, LINE_ROW_CENTRE, atlas), coverageAt(line, LINE_FROM_CENTRE, LINE_ROW_CENTRE + 1, atlas)]).toEqual([COVERED, UNCOVERED]);
        expect(colorAt(line, LINE_TO_CENTRE, LINE_ROW_CENTRE, atlas, undefined)).toEqual({r: 1, g: 1, b: 1, a: COVERED});
        expect(coverageAt({...instance(UI_GPU_FILL, NO_RADIUS), lineEnds: ends}, PROBE.x + CENTRE, PROBE.y + CENTRE, atlas)).toBe(COVERED);
    });
});

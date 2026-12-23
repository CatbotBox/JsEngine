import {describe, expect, test} from "../../../../engine/testing/harness";
import {CHANNEL_MAX} from "../../../../engine/rendering/packedRgb";
import {GPU_SHADER_STAGE} from "../../gpuTypes";
import {wgslFloat} from "../../shaders/wgsl";
import * as reference from "../../testing/uiGpuReferenceRaster";
import {wgslFieldNamesOf, wgslFieldsOf} from "../../testing/wgslStructs";
import {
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
const SHADER_CODE = uiGpuDrawShader().code;
const KINDS = 7;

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
        const fields = wgslFieldsOf(SHADER_CODE, "UiInstance"), wordOf = (name: string) => fields.findIndex(field => field.name === name);
        expect([fields.length, UI_GPU_INSTANCE_BYTES]).toEqual([UI_GPU_INSTANCE_WORDS, 48]);
        expect([
            "rectLeftTop", "rectRightBottom", "clipLeftTop", "clipRightBottom", "color", "kindAndEdges", "thicknessPx", "outerRadiusPx", "innerRadiusPx", "atlasOrigin", "textureSize", "lineWidthPx",
        ].map(wordOf)).toEqual([
            UI_GPU_RECT_LEFT_TOP_WORD, UI_GPU_RECT_RIGHT_BOTTOM_WORD, UI_GPU_CLIP_LEFT_TOP_WORD, UI_GPU_CLIP_RIGHT_BOTTOM_WORD, UI_GPU_COLOR_WORD,
            UI_GPU_KIND_AND_EDGES_WORD, UI_GPU_THICKNESS_WORD, UI_GPU_OUTER_RADIUS_WORD, UI_GPU_INNER_RADIUS_WORD, UI_GPU_ATLAS_ORIGIN_WORD,
            UI_GPU_TEXTURE_SIZE_WORD, UI_GPU_LINE_WIDTH_WORD,
        ]);
        expect(fields.filter(field => field.type !== "u32").map(field => [wordOf(field.name), field.type])).toEqual([[UI_GPU_OUTER_RADIUS_WORD, "f32"], [UI_GPU_INNER_RADIUS_WORD, "f32"], [UI_GPU_LINE_WIDTH_WORD, "f32"]]);
    });

    test("a line reads its start from the two float words, its end from the bits of the next two and its capsule width from the last, as the packing writes them", () => {
        expect([UI_GPU_LINE_START_X_WORD, UI_GPU_LINE_START_Y_WORD, UI_GPU_LINE_END_X_WORD, UI_GPU_LINE_END_Y_WORD]).toEqual([
            UI_GPU_OUTER_RADIUS_WORD, UI_GPU_INNER_RADIUS_WORD, UI_GPU_ATLAS_ORIGIN_WORD, UI_GPU_TEXTURE_SIZE_WORD,
        ]);
        expect(SHADER_CODE.includes("return vec4f(instance.outerRadiusPx, instance.innerRadiusPx, bitcast<f32>(instance.atlasOrigin), bitcast<f32>(instance.textureSize));")).toBe(true);
        expect(SHADER_CODE.includes("return capsuleCoverage(px, shaded.lineEnds, shaded.lineWidthPx);")).toBe(true);
    });

    test("the frame uniform holds the framebuffer size, then the framebuffer pixels per canvas pixel, at the offsets the pass writes", () => {
        expect(wgslFieldNamesOf(SHADER_CODE, "UiFrame")).toEqual(["framebufferSizePx", "framebufferPxPerCanvasPx"]);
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

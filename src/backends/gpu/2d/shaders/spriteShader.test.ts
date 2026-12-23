import {describe, expect, test} from "../../../../engine/testing/harness";
import {FLOAT_BYTES} from "../../gpuLightPacking";
import {GPU_SHADER_STAGE} from "../../gpuTypes";
import {missingFrom, wgslFieldNamesOf, wgslFunctionBody} from "../../testing/wgslText";
import {SPRITE_ATLAS_OFFSET, SPRITE_COLOR_OFFSET, SPRITE_DEPTH_OFFSET, SPRITE_INSTANCE_FLOATS, SPRITE_RECT_OFFSET} from "../gpuSpriteInstances";
import {
    SPRITE,
    SPRITE_ATLAS_LOCATION,
    SPRITE_COLOR_LOCATION,
    SPRITE_DEPTH_EXTENT,
    SPRITE_DEPTH_LOCATION,
    SPRITE_FRAME_BIND_GROUP,
    SPRITE_FRAME_BIND_GROUP_LAYOUT,
    SPRITE_FRAME_RENDER_SCALE_OFFSET,
    SPRITE_FRAME_SIZE_OFFSET,
    SPRITE_FRAME_UNIFORM_FLOATS,
    SPRITE_FRAME_UNIFORMS_BINDING,
    SPRITE_PAGE_BIND_GROUP,
    SPRITE_PAGE_BIND_GROUP_LAYOUT,
    SPRITE_PAGE_TEXTURE_BINDING,
    SPRITE_QUAD_VERTICES,
    SPRITE_RECT_LOCATION,
    SPRITE_VERTEX_BUFFERS,
} from "./spriteShader";

const VEC2_FLOATS = 2;
const UNIFORM_STRUCT_ALIGNMENT_BYTES = 16;

describe("sprite WGSL", () => {
    test("declares the bindings its bind group layouts use", () => {
        const code = SPRITE.code;
        expect([...SPRITE_FRAME_BIND_GROUP_LAYOUT.entries].map(entry => [entry.binding, entry.visibility, entry.buffer?.type]))
            .toEqual([[SPRITE_FRAME_UNIFORMS_BINDING, GPU_SHADER_STAGE.VERTEX | GPU_SHADER_STAGE.FRAGMENT, "uniform"]]);
        expect([...SPRITE_PAGE_BIND_GROUP_LAYOUT.entries].map(entry => [entry.binding, entry.visibility, entry.texture?.sampleType]))
            .toEqual([[SPRITE_PAGE_TEXTURE_BINDING, GPU_SHADER_STAGE.FRAGMENT, "float"]]);
        expect(missingFrom(code, [
            `@group(${SPRITE_FRAME_BIND_GROUP}) @binding(${SPRITE_FRAME_UNIFORMS_BINDING}) var<uniform> spriteFrame: SpriteFrame;`,
            `@group(${SPRITE_PAGE_BIND_GROUP}) @binding(${SPRITE_PAGE_TEXTURE_BINDING}) var atlasPage: texture_2d<f32>;`,
        ])).toEqual([]);
    });

    test("reads every instance attribute at the location, offset and format the instance packing writes, one instance per quad", () => {
        const code = SPRITE.code;
        const [buffer] = SPRITE_VERTEX_BUFFERS;
        expect([buffer.arrayStride, buffer.stepMode]).toEqual([SPRITE_INSTANCE_FLOATS * FLOAT_BYTES, "instance"]);
        expect([...buffer.attributes].map(attribute => [attribute.shaderLocation, attribute.offset, attribute.format])).toEqual([
            [SPRITE_RECT_LOCATION, SPRITE_RECT_OFFSET * FLOAT_BYTES, "float32x4"],
            [SPRITE_ATLAS_LOCATION, SPRITE_ATLAS_OFFSET * FLOAT_BYTES, "uint32x4"],
            [SPRITE_COLOR_LOCATION, SPRITE_COLOR_OFFSET * FLOAT_BYTES, "float32x4"],
            [SPRITE_DEPTH_LOCATION, SPRITE_DEPTH_OFFSET * FLOAT_BYTES, "float32"],
        ]);
        expect(missingFrom(code, [
            `@location(${SPRITE_RECT_LOCATION}) rect: vec4f`,
            `@location(${SPRITE_ATLAS_LOCATION}) atlas: vec4u`,
            `@location(${SPRITE_COLOR_LOCATION}) color: vec4f`,
            `@location(${SPRITE_DEPTH_LOCATION}) depth: f32`,
            `array<vec2f, ${SPRITE_QUAD_VERTICES}>`,
        ])).toEqual([]);
    });

    test("the frame uniforms hold the framebuffer size then the render scale, 16-byte aligned", () => {
        expect(wgslFieldNamesOf(SPRITE.code, "SpriteFrame")).toEqual(["framebufferSize", "renderScale"]);
        expect([SPRITE_FRAME_SIZE_OFFSET, SPRITE_FRAME_RENDER_SCALE_OFFSET]).toEqual([0, VEC2_FLOATS]);
        expect(SPRITE_FRAME_UNIFORM_FLOATS * FLOAT_BYTES % UNIFORM_STRUCT_ALIGNMENT_BYTES).toBe(0);
    });

    test("takes its depth extent from the TypeScript side and maps clamped depth onto 0..1", () => {
        const code = SPRITE.code;
        expect(missingFrom(code, [
            `const DEPTH_EXTENT: f32 = f32(${SPRITE_DEPTH_EXTENT});`,
            "(clamp(instance.depth, -DEPTH_EXTENT, DEPTH_EXTENT) + DEPTH_EXTENT) / (2.0 * DEPTH_EXTENT)",
        ])).toEqual([]);
        expect(code.includes("${")).toBe(false);
    });

    test("the fragment loads its texel without a sampler by the CPU rasterizer's integer nearest scaling, and drops transparent results", () => {
        const fragment = wgslFunctionBody(SPRITE.code, "fn fragmentMain");
        expect(missingFrom(fragment, [
            "floor(input.clip.xy / spriteFrame.renderScale)",
            "vec2u(local) * input.atlas.zw / vec2u(rectSize)",
            "textureLoad(atlasPage, input.atlas.xy + texel, 0)",
        ])).toEqual([]);
        expect(fragment.includes("textureSample")).toBe(false);
        expect(missingFrom(fragment, [
            "if (alpha <= 0.0)",
            "sampled.rgb * input.color.rgb",
        ])).toEqual([]);
    });
});

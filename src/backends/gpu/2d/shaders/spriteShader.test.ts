import {describe, expect, test} from "../../../../engine/testing/harness";
import {FLOAT_BYTES} from "../../gpuLightPacking";
import {GPU_SHADER_STAGE} from "../../gpuTypes";
import {wgslFloat} from "../../shaders/wgsl";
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

function fieldsOf(code: string, struct: string): string[] {
    const body = new RegExp(`struct ${struct} \\{([^}]*)\\}`).exec(code)?.[1] ?? "";
    return [...body.matchAll(/(\w+):/g)].map(match => match[1]);
}

function functionBody(code: string, signatureStart: string): string {
    const start = code.indexOf(signatureStart);
    const end = code.indexOf("\n}", start);
    return code.slice(start, end);
}

describe("sprite WGSL", () => {
    test("declares the bindings its bind group layouts use", () => {
        const code = SPRITE.code;
        expect([...SPRITE_FRAME_BIND_GROUP_LAYOUT.entries].map(entry => [entry.binding, entry.visibility, entry.buffer?.type]))
            .toEqual([[SPRITE_FRAME_UNIFORMS_BINDING, GPU_SHADER_STAGE.VERTEX | GPU_SHADER_STAGE.FRAGMENT, "uniform"]]);
        expect([...SPRITE_PAGE_BIND_GROUP_LAYOUT.entries].map(entry => [entry.binding, entry.visibility, entry.texture?.sampleType]))
            .toEqual([[SPRITE_PAGE_TEXTURE_BINDING, GPU_SHADER_STAGE.FRAGMENT, "float"]]);
        expect(code.includes(`@group(${SPRITE_FRAME_BIND_GROUP}) @binding(${SPRITE_FRAME_UNIFORMS_BINDING}) var<uniform> spriteFrame: SpriteFrame;`)).toBe(true);
        expect(code.includes(`@group(${SPRITE_PAGE_BIND_GROUP}) @binding(${SPRITE_PAGE_TEXTURE_BINDING}) var atlasPage: texture_2d<f32>;`)).toBe(true);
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
        expect(code.includes(`@location(${SPRITE_RECT_LOCATION}) rect: vec4f`)).toBe(true);
        expect(code.includes(`@location(${SPRITE_ATLAS_LOCATION}) atlas: vec4u`)).toBe(true);
        expect(code.includes(`@location(${SPRITE_COLOR_LOCATION}) color: vec4f`)).toBe(true);
        expect(code.includes(`@location(${SPRITE_DEPTH_LOCATION}) depth: f32`)).toBe(true);
        expect(code.includes(`array<vec2f, ${SPRITE_QUAD_VERTICES}>`)).toBe(true);
    });

    test("the frame uniforms hold the framebuffer size then the render scale, 16-byte aligned", () => {
        expect(fieldsOf(SPRITE.code, "SpriteFrame")).toEqual(["framebufferSize", "renderScale"]);
        expect([SPRITE_FRAME_SIZE_OFFSET, SPRITE_FRAME_RENDER_SCALE_OFFSET]).toEqual([0, VEC2_FLOATS]);
        expect(SPRITE_FRAME_UNIFORM_FLOATS * FLOAT_BYTES % UNIFORM_STRUCT_ALIGNMENT_BYTES).toBe(0);
    });

    test("takes its depth extent from the TypeScript side and maps clamped depth onto 0..1", () => {
        const code = SPRITE.code;
        expect(code.includes(`const DEPTH_EXTENT: f32 = ${wgslFloat(SPRITE_DEPTH_EXTENT)};`)).toBe(true);
        expect(code.includes("(clamp(instance.depth, -DEPTH_EXTENT, DEPTH_EXTENT) + DEPTH_EXTENT) / (2.0 * DEPTH_EXTENT)")).toBe(true);
        expect(code.includes("${")).toBe(false);
    });

    test("the fragment loads its texel without a sampler by the CPU rasterizer's integer nearest scaling, and drops transparent results", () => {
        const fragment = functionBody(SPRITE.code, "fn fragmentMain");
        expect(fragment.includes("floor(input.clip.xy / spriteFrame.renderScale)")).toBe(true);
        expect(fragment.includes("vec2u(local) * input.atlas.zw / vec2u(rectSize)")).toBe(true);
        expect(fragment.includes("textureLoad(atlasPage, input.atlas.xy + texel, 0)")).toBe(true);
        expect(fragment.includes("textureSample")).toBe(false);
        expect(fragment.includes("if (alpha <= 0.0)")).toBe(true);
        expect(fragment.includes("sampled.rgb * input.color.rgb")).toBe(true);
    });
});

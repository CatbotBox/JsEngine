import {describe, expect, test} from "../../../engine/testing/harness";
import {MAT4_FLOATS} from "../../../engine/math/mat4Layout";
import {LIGHT_KIND_DIRECTIONAL, LIGHT_KIND_RECT, LIGHT_KIND_SPHERE, LIGHT_KIND_SPOT, LIGHT_KIND_TUBE} from "../../../engine/rendering/3d/lighting/sceneLights";
import {
    AREA_LIGHT_WIDENING_DIVISOR, ROUGHNESS_FROM_SHININESS, SMALLEST_LIGHT_DISTANCE, SMALLEST_RAY_PLANE_COSINE, SMALLEST_ROUGHNESS, SMALLEST_SEGMENT_RAY_SPREAD,
} from "../../../engine/rendering/3d/lighting/shapedLightMath";
import {FRAME_TIME_OFFSET, FRAME_UNIFORM_FLOATS} from "../gpuCamera";
import {SRGB_ENCODED_LINEAR_LIMIT, SRGB_GAMMA, SRGB_LINEAR_LIMIT, SRGB_LINEAR_SLOPE, SRGB_OFFSET, SRGB_SCALE} from "../gpuColorSpace";
import {INSTANCE_FLOATS, INSTANCE_PARAMS_OFFSET} from "../gpuInstanceBatcher";
import * as lights from "../gpuLightPacking";
import {FLOAT_BYTES, LIGHTS_UNLIT, NO_SHADOW_MAP_SLOT, VEC4_FLOATS} from "../gpuLightPacking";
import {MESH_VERTEX_FLOATS} from "../gpuMeshPacking";
import {LARGEST_HDR_SCENE_VALUE} from "../gpuSceneOutput";
import * as shadows from "../gpuShadowPacking";
import {FULLY_LIT, NO_SHADOWED_LIGHT, SHADOW_MAP_FARTHEST_DEPTH, SHADOW_PROJECTION_CUBE, SHADOW_PROJECTION_PERSPECTIVE} from "../gpuShadowPacking";
import {LIT_SURFACE_SHADER, SURFACE_SHADER_PARAMS} from "../gpuSurfaceShader";
import {GPU_SHADER_STAGE} from "../gpuTypes";
import {bindingsOf, missingFrom, undeclaredBindingsIn, wgslFieldNamesOf, wgslFieldsOf, wgslFunctionBody, wrongConstantsIn} from "../testing/wgslText";
import * as lit from "./basicLitShader";
import {
    ALPHA_TEST_THRESHOLD, assembleSurfaceShader, BASIC_LIT, HDR_SCENE_OUTPUT_OVERRIDE, HIGHEST_NORMAL_DOT_HALF, INSTANCE_MATRIX_FIRST_LOCATION, INSTANCE_PARAMS_FIRST_LOCATION, LIT_SURFACE_WGSL,
    MATERIAL_UNTEXTURED, SHADOW_PCF_REACH_TAPS, SHADOW_PCF_TAPS, SMALLEST_HIGHLIGHT_BASE, SPECULAR_TEXTURE_MIP_LEVEL, SURFACE_FUNCTION_SIGNATURE,
} from "./basicLitShader";
import {COLOR_SPACE_WGSL} from "./colorSpaceShader";
import {OVERLAY, OVERLAY_BIND_GROUP, OVERLAY_BIND_GROUP_LAYOUT, OVERLAY_SAMPLER_BINDING, OVERLAY_TEXTURE_BINDING} from "./overlayShader";
import * as layout from "./postProcessLayout";
import * as post from "./postProcessShader";
import {POST_PROCESS_WGSL} from "./postProcessShader";
import * as caster from "./shadowCasterShader";
import {SHADOW_CASTER_WGSL} from "./shadowCasterShader";
import {wgslFloat} from "./wgsl";

const LIT = BASIC_LIT.code;
const UNIFORM_STRUCT_ALIGNMENT_FLOATS = 4;
const VEC4_COMPONENTS = "xyzw";
const SIDES = 4;
const TOON_SOURCE = `${SURFACE_FUNCTION_SIGNATURE} {
    let bands = max(input.params[0], 1.0);
    return vec4f(floor(lightDiffuse(input) * bands) / bands * input.diffuseColor, 1.0);
}
`;

function occurrences(text: string, token: string): number {
    return text.split(token).length - 1;
}

describe("the lit shader's inputs", () => {
    test("declares the bindings the bind group layouts use, with the types they bind", () => {
        expect([...undeclaredBindingsIn(LIT, lit.FRAME_BIND_GROUP, lit.FRAME_BIND_GROUP_LAYOUT), ...undeclaredBindingsIn(LIT, lit.MATERIAL_BIND_GROUP, lit.MATERIAL_BIND_GROUP_LAYOUT)]).toEqual([]);
        expect(bindingsOf(lit.FRAME_BIND_GROUP_LAYOUT)).toEqual([
            lit.FRAME_UNIFORMS_BINDING, lit.LIGHTS_BINDING, lit.SHADOWS_BINDING, lit.DIRECTIONAL_SHADOW_MAPS_BINDING, lit.SHADOW_SAMPLER_BINDING, lit.SPOT_SHADOW_MAPS_BINDING, lit.POINT_SHADOW_MAPS_BINDING,
        ]);
        expect(bindingsOf(lit.MATERIAL_BIND_GROUP_LAYOUT)).toEqual([lit.MATERIAL_UNIFORMS_BINDING, lit.MATERIAL_SAMPLER_BINDING, lit.MATERIAL_TEXTURE_BINDING, lit.MATERIAL_SPECULAR_TEXTURE_BINDING]);
        expect(missingFrom(LIT, [
            `@binding(${lit.SHADOWS_BINDING}) var<storage, read> sceneShadows: Shadows;`,
            `@binding(${lit.DIRECTIONAL_SHADOW_MAPS_BINDING}) var directionalShadowMaps: texture_depth_2d_array;`,
            `@binding(${lit.SHADOW_SAMPLER_BINDING}) var sceneShadowSampler: sampler_comparison;`,
            `@binding(${lit.SPOT_SHADOW_MAPS_BINDING}) var spotShadowMaps: texture_depth_2d_array;`,
            `@binding(${lit.POINT_SHADOW_MAPS_BINDING}) var pointShadowMaps: texture_depth_cube_array;`,
            `@binding(${lit.MATERIAL_SPECULAR_TEXTURE_BINDING}) var specularTexture: texture_2d<f32>;`,
        ])).toEqual([]);
        const shadowEntries = [...lit.FRAME_BIND_GROUP_LAYOUT.entries].filter(entry => entry.binding >= lit.SHADOWS_BINDING);
        expect(shadowEntries.map(entry => [entry.visibility, entry.buffer?.type, entry.texture?.sampleType, entry.texture?.viewDimension, entry.sampler?.type])).toEqual([
            [GPU_SHADER_STAGE.FRAGMENT, "read-only-storage", undefined, undefined, undefined],
            [GPU_SHADER_STAGE.FRAGMENT, undefined, "depth", "2d-array", undefined],
            [GPU_SHADER_STAGE.FRAGMENT, undefined, undefined, undefined, "comparison"],
            [GPU_SHADER_STAGE.FRAGMENT, undefined, "depth", "2d-array", undefined],
            [GPU_SHADER_STAGE.FRAGMENT, undefined, "depth", "cube-array", undefined],
        ]);
    });

    test("reads every vertex attribute the vertex buffer layouts provide, at the same locations and strides", () => {
        const meshBuffer = lit.BASIC_LIT_VERTEX_BUFFERS[lit.MESH_VERTEX_BUFFER_SLOT], instanceBuffer = lit.BASIC_LIT_VERTEX_BUFFERS[lit.INSTANCE_VERTEX_BUFFER_SLOT];
        const locations = lit.BASIC_LIT_VERTEX_BUFFERS.flatMap(buffer => [...buffer.attributes].map(attribute => attribute.shaderLocation));
        expect(locations).toEqual([
            lit.POSITION_LOCATION, lit.NORMAL_LOCATION, lit.UV_LOCATION, ...[0, 1, 2, 3].map(column => INSTANCE_MATRIX_FIRST_LOCATION + column), lit.INSTANCE_TINT_LOCATION,
            INSTANCE_PARAMS_FIRST_LOCATION, INSTANCE_PARAMS_FIRST_LOCATION + 1,
        ]);
        expect(missingFrom(LIT, [
            ...locations.map(location => `@location(${location})`), `@location(${lit.INSTANCE_TINT_LOCATION}) tint`,
            `@location(${INSTANCE_PARAMS_FIRST_LOCATION}) params0: vec4f`, `@location(${INSTANCE_PARAMS_FIRST_LOCATION + 1}) params1: vec4f`,
        ])).toEqual([]);
        const params = [...instanceBuffer.attributes].filter(attribute => attribute.shaderLocation >= INSTANCE_PARAMS_FIRST_LOCATION);
        expect(params.map(attribute => [attribute.offset, attribute.format])).toEqual([[INSTANCE_PARAMS_OFFSET * FLOAT_BYTES, "float32x4"], [(INSTANCE_PARAMS_OFFSET + VEC4_FLOATS) * FLOAT_BYTES, "float32x4"]]);
        expect(lit.INSTANCE_PARAMS_VECTORS * VEC4_FLOATS).toBe(SURFACE_SHADER_PARAMS);
        expect([meshBuffer.arrayStride, instanceBuffer.arrayStride, instanceBuffer.stepMode]).toEqual([MESH_VERTEX_FLOATS * FLOAT_BYTES, INSTANCE_FLOATS * FLOAT_BYTES, "instance"]);
    });

    test("takes its constants from the TypeScript side", () => {
        expect(wrongConstantsIn(LIT, "f32", {
            LIGHT_KIND_DIRECTIONAL, LIGHT_KIND_SPOT, LIGHT_KIND_SPHERE, LIGHT_KIND_TUBE, LIGHT_KIND_RECT,
            AREA_LIGHT_WIDENING_DIVISOR, ROUGHNESS_FROM_SHININESS, SMALLEST_ROUGHNESS, SMALLEST_LIGHT_DISTANCE, SMALLEST_SEGMENT_RAY_SPREAD, SMALLEST_RAY_PLANE_COSINE,
            ALPHA_TEST_THRESHOLD, MATERIAL_UNTEXTURED, HIGHEST_NORMAL_DOT_HALF, SMALLEST_HIGHLIGHT_BASE, SPECULAR_TEXTURE_MIP_LEVEL,
            NO_SHADOW_MAP_SLOT, FULLY_LIT, SHADOW_MAP_FARTHEST_DEPTH, SHADOW_PCF_TAPS, LARGEST_HDR_SCENE_VALUE,
        })).toEqual([]);
        expect(wrongConstantsIn(LIT, "u32", {LIGHTS_UNLIT, SURFACE_SHADER_PARAMS, NO_SHADOWED_LIGHT, SHADOW_PROJECTION_PERSPECTIVE, SHADOW_PROJECTION_CUBE})).toEqual([]);
        expect(wrongConstantsIn(LIT, "i32", {SHADOW_PCF_REACH_TAPS})).toEqual([]);
        expect(new Set([LIGHT_KIND_DIRECTIONAL, LIGHT_KIND_SPOT, LIGHT_KIND_SPHERE, LIGHT_KIND_TUBE, LIGHT_KIND_RECT]).size).toBe(5);
        expect([LIT, SHADOW_CASTER_WGSL, COLOR_SPACE_WGSL, POST_PROCESS_WGSL].map(code => code.includes("${"))).toEqual([false, false, false, false]);
        expect([wgslFloat(0), wgslFloat(1), wgslFloat(0.5), wgslFloat(1e-12)]).toEqual(["0.0", "1.0", "0.5", "1e-12"]);
    });

    test("uniform and storage structs list their fields at the offsets the packing writes, 16-byte aligned", () => {
        expect(wgslFieldNamesOf(LIT, "Frame")).toEqual(["view", "projection", "time"]);
        expect([FRAME_TIME_OFFSET, FRAME_UNIFORM_FLOATS % UNIFORM_STRUCT_ALIGNMENT_FLOATS]).toEqual([FRAME_UNIFORM_FLOATS - UNIFORM_STRUCT_ALIGNMENT_FLOATS, 0]);
        const frameUniforms = [...lit.FRAME_BIND_GROUP_LAYOUT.entries].find(entry => entry.binding === lit.FRAME_UNIFORMS_BINDING)!;
        expect(frameUniforms.visibility & GPU_SHADER_STAGE.FRAGMENT).toBe(GPU_SHADER_STAGE.FRAGMENT);
        expect(wgslFieldNamesOf(LIT, "Material")).toEqual(["diffuse", "emissive", "specularShininess", "textured", "specularCutoff", "reserved0", "reserved1"]);

        expect(wgslFieldNamesOf(LIT, "Lights")).toEqual(["ambient", "count", "lit", "reserved0", "reserved1", "hemisphereGradient", "lights"]);
        expect(missingFrom(LIT, ["    reserved1: u32,\n    hemisphereGradient: mat3x3f,\n    lights: array<Light>,"])).toEqual([]);
        expect(lights.LIGHTS_HEADER_FLOATS).toBe(lights.LIGHTS_HEMISPHERE_GRADIENT_OFFSET + lights.MAT3_COLUMNS * VEC4_FLOATS);
        const lightFields = wgslFieldsOf(LIT, "Light");
        expect(lightFields).toEqual(["vector", "color", "kindRangeSquared", "direction", "axisX", "axisY", "shape"].map(name => ({name, type: "vec4f"})));
        expect(lightFields.map((_, index) => index * VEC4_FLOATS)).toEqual([
            lights.LIGHT_VECTOR_OFFSET, lights.LIGHT_COLOR_OFFSET, lights.LIGHT_KIND_OFFSET, lights.LIGHT_DIRECTION_OFFSET, lights.LIGHT_AXIS_X_OFFSET, lights.LIGHT_AXIS_Y_OFFSET, lights.LIGHT_SHAPE_OFFSET,
        ]);
        expect(lights.LIGHT_STRIDE_FLOATS).toBe(lightFields.length * VEC4_FLOATS);

        expect(wgslFieldNamesOf(LIT, "Shadows")).toEqual(["primaryLightIndex", "mapCount", "reserved0", "reserved1", "maps"]);
        expect(missingFrom(LIT, ["    maps: array<ShadowMap>,\n}"])).toEqual([]);
        expect([shadows.SHADOWS_PRIMARY_LIGHT_OFFSET, shadows.SHADOWS_MAP_COUNT_OFFSET, shadows.SHADOWS_HEADER_FLOATS]).toEqual([0, 1, VEC4_FLOATS]);
        expect(wgslFieldNamesOf(LIT, "ShadowMap")).toEqual([
            "viewToLight", "projection", "layer", "depthBias", "normalOffset", "filterStep", "strength", "fadeStart", "fadeInverseLength", "depthScale", "depthOffset", "reserved0", "reserved1",
        ]);
        expect([
            shadows.SHADOW_MAP_VIEW_TO_LIGHT_OFFSET, shadows.SHADOW_MAP_PROJECTION_OFFSET, shadows.SHADOW_MAP_LAYER_OFFSET, shadows.SHADOW_MAP_DEPTH_BIAS_OFFSET, shadows.SHADOW_MAP_NORMAL_OFFSET_OFFSET,
            shadows.SHADOW_MAP_FILTER_STEP_OFFSET, shadows.SHADOW_MAP_STRENGTH_OFFSET, shadows.SHADOW_MAP_FADE_START_OFFSET, shadows.SHADOW_MAP_FADE_INVERSE_LENGTH_OFFSET,
            shadows.SHADOW_MAP_DEPTH_SCALE_OFFSET, shadows.SHADOW_MAP_DEPTH_OFFSET_OFFSET, shadows.SHADOW_MAP_STRIDE_FLOATS,
        ]).toEqual([0, ...Array.from({length: 10}, (_, field) => MAT4_FLOATS + field), MAT4_FLOATS + 12]);
    });
});

describe("the lit shader's surface and lighting", () => {
    test("the built-in lit shader is the template with the lit surface, and a custom surface shader the same template followed by its snippet", () => {
        expect([BASIC_LIT.name, LIT.endsWith(LIT_SURFACE_WGSL)]).toEqual([LIT_SURFACE_SHADER, true]);
        expect(missingFrom(LIT_SURFACE_WGSL, [`${SURFACE_FUNCTION_SIGNATURE} {\n    return input.lit;\n}`])).toEqual([]);
        const toon = assembleSurfaceShader("toon", TOON_SOURCE), template = LIT.slice(0, LIT.length - LIT_SURFACE_WGSL.length);
        expect([toon.code, template.includes(SURFACE_FUNCTION_SIGNATURE)]).toEqual([template + TOON_SOURCE, false]);
        for (const shader of [BASIC_LIT, toon]) expect([shader.vertexEntryPoint, shader.fragmentEntryPoint]).toEqual([lit.SURFACE_VERTEX_ENTRY_POINT, lit.SURFACE_FRAGMENT_ENTRY_POINT]);
        expect(toon.name).toBe("toon");
    });

    test("the surface input and its lighting helpers are declared for snippets to use", () => {
        expect(wgslFieldNamesOf(LIT, "SurfaceInput")).toEqual([
            "pixelPosition", "viewPosition", "viewNormal", "toCamera", "uv", "texel", "gloss", "tint",
            "diffuseColor", "emissiveColor", "specularColor", "shininess", "lit", "params", "time", "shadow",
        ]);
        expect(wgslFieldNamesOf(LIT, "SurfaceLight")).toEqual(["toLight", "color", "attenuation"]);
        expect(missingFrom(LIT, [
            "fn lightDiffuse(input: SurfaceInput) -> vec3f", "fn lightSpecular(input: SurfaceInput) -> vec3f", "fn sceneIsLit() -> bool", "fn ambientLight() -> vec3f", "fn sceneLightCount() -> u32",
            "fn sceneLight(index: u32, viewPosition: vec3f) -> SurfaceLight", "fn lightSums(normal: vec3f, viewPosition: vec3f, specular: bool) -> LightSums",
            "fn shadowVisibility(normal: vec3f, viewPosition: vec3f) -> f32", "fn shadowedLightIndex() -> u32", "fn lightShadow(index: u32, input: SurfaceInput) -> f32",
            "surfaceInput.time = frame.time;", "let light = sceneLight(i, viewPosition);",
        ])).toEqual([]);
    });

    test("the highlight is skipped for materials without specular, gated by the cutoff, and added after the texel multiply", () => {
        expect(missingFrom(LIT, [
            "return material.specularCutoff <= HIGHEST_NORMAL_DOT_HALF;",
            "let specular = materialHasSpecular();",
            "if (normalDotHalf < material.specularCutoff) {",
            "textureSampleLevel(specularTexture, materialSampler, input.uv, SPECULAR_TEXTURE_MIP_LEVEL)",
            "rgb *= input.texel.rgb;",
        ])).toEqual([]);
        expect(LIT.indexOf("return vec4f(rgb + highlightRgb, 1.0);")).toBeGreaterThan(LIT.indexOf("rgb *= input.texel.rgb;"));
    });

    test("clamps to the display range and writes its result unchanged unless the HDR override is set", () => {
        expect(missingFrom(LIT, [
            `override ${HDR_SCENE_OUTPUT_OVERRIDE}: bool = false;`,
            COLOR_SPACE_WGSL,
            `fn sceneRange(rgb: vec3f) -> vec3f {\n    if (${HDR_SCENE_OUTPUT_OVERRIDE}) {\n        return rgb;\n    }\n    return saturate(rgb);\n}`,
            `fn sceneOutput(color: vec4f) -> vec4f {\n    if (${HDR_SCENE_OUTPUT_OVERRIDE}) {\n`
                + "        return vec4f(min(displayToLinear(max(color.rgb, vec3f(0.0))), vec3f(LARGEST_HDR_SCENE_VALUE)), color.a);\n    }\n    return color;\n}",
            "rgb = sceneRange(sums.diffuse * albedo + input.emissiveColor * input.tint.rgb);",
            "surfaceInput.lit = litColor(surfaceInput);\n    return sceneOutput(surface(surfaceInput));",
        ])).toEqual([]);
        expect(LIT.includes("saturate(sums.diffuse")).toBe(false);
    });

    test("reads each light scalar from the vec4 component the packing writes it to", () => {
        const component = (offset: number, field: number) => VEC4_COMPONENTS[offset - field];
        const range = `entry.kindRangeSquared.${component(lights.LIGHT_RANGE_SQUARED_OFFSET, lights.LIGHT_KIND_OFFSET)}`;
        const radius = `entry.shape.${component(lights.LIGHT_RADIUS_OFFSET, lights.LIGHT_SHAPE_OFFSET)}`;
        const halfLength = `entry.axisX.${component(lights.LIGHT_EXTENT_X_OFFSET, lights.LIGHT_AXIS_X_OFFSET)}`;
        const halfHeight = `entry.axisY.${component(lights.LIGHT_EXTENT_Y_OFFSET, lights.LIGHT_AXIS_Y_OFFSET)}`;
        const cosOuter = `entry.shape.${component(lights.LIGHT_CONE_COS_OUTER_OFFSET, lights.LIGHT_SHAPE_OFFSET)}`, coneScale = `entry.shape.${component(lights.LIGHT_CONE_SCALE_OFFSET, lights.LIGHT_SHAPE_OFFSET)}`;
        expect(missingFrom(wgslFunctionBody(LIT, "fn spotLight("), [`(alongCone - ${cosOuter}) * ${coneScale}`])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn capsuleLight("), [
            `clamp(-dot(toCentre, entry.axisX.xyz), -${halfLength}, ${halfLength})`, `max(coreDistance - ${radius}, 0.0)`, `surfaceDistance * surfaceDistance, ${range})`,
        ])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn closestRectPoint("), [`clamp(dot(fromCentre, entry.axisY.xyz), -${halfHeight}, ${halfHeight})`])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn capsuleSpecular("), [`let halfLength = ${halfLength};\n    let radius = ${radius};`])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn rectSpecular("), [`widenedRoughness(roughness, ${halfHeight}, centreDistance)`])).toEqual([]);
        expect(missingFrom(LIT, [`let slot = sceneLights.lights[index].kindRangeSquared.${component(lights.LIGHT_SHADOW_MAP_OFFSET, lights.LIGHT_KIND_OFFSET)};`])).toEqual([]);
    });

    test("sceneLight dispatches every kind with the point light as the fallback, only area lights move the highlight's representative point, and the hemisphere only adds to the ambient term", () => {
        const dispatch = wgslFunctionBody(LIT, "fn sceneLight(");
        expect(missingFrom(dispatch, [
            "if (kind == LIGHT_KIND_SPOT) {\n        return spotLight(entry, viewPosition);",
            "if (kind == LIGHT_KIND_SPHERE || kind == LIGHT_KIND_TUBE) {\n        return capsuleLight(entry, viewPosition);",
            "if (kind == LIGHT_KIND_RECT) {\n        return rectLight(entry, viewPosition);",
        ])).toEqual([]);
        expect(dispatch.trimEnd().endsWith("return pointLight(entry, viewPosition);\n}")).toBe(true);
        expect(missingFrom(wgslFunctionBody(LIT, "fn specularLobe("), [
            "return capsuleSpecular(entry, viewPosition, reflection, light);", "return rectSpecular(entry, viewPosition, reflection, light);",
            "    }\n    return SpecularLobe(light.toLight, light.attenuation);\n}",
        ])).toEqual([]);
        expect(missingFrom(LIT, [
            "reflection = reflect(-toCamera, normal);", "var sums = LightSums(ambientLight() + hemisphereLight(normal), vec3f(0.0));", "return sceneLights.hemisphereGradient * normal;",
        ])).toEqual([]);
        expect(occurrences(LIT, "hemisphereLight(")).toBe(2);
    });
});

describe("the shadow shaders", () => {
    test("every map kind filters with the same square PCF kernel", () => {
        expect(SHADOW_PCF_TAPS).toBe((SHADOW_PCF_REACH_TAPS * 2 + 1) ** 2);
        expect(["y", "x"].map(axis => occurrences(LIT, `for (var ${axis} = -SHADOW_PCF_REACH_TAPS; ${axis} <= SHADOW_PCF_REACH_TAPS; ${axis}++)`))).toEqual([2, 2]);
        expect(missingFrom(LIT, [
            "textureSampleCompareLevel(maps, sceneShadowSampler, tap, layer, depth)",
            "textureSampleCompareLevel(pointShadowMaps, sceneShadowSampler, tap, map.layer, depth)",
            "filteredShadow(directionalShadowMaps, uv, map.layer, depth, map.filterStep)",
            "filteredShadow(spotShadowMaps, uv, map.layer, depth, map.filterStep)",
        ])).toEqual([]);
    });

    test("each map kind has its own lookup: directional fades and offsets in view units, spot and point offset and bias by the distance to the light", () => {
        const dispatch = wgslFunctionBody(LIT, "fn lightShadowAt(");
        expect(missingFrom(dispatch, [
            "if (map.projection == SHADOW_PROJECTION_CUBE) {\n        return pointShadow(map, normal, viewPosition);",
            "if (map.projection == SHADOW_PROJECTION_PERSPECTIVE) {\n        return spotShadow(map, normal, viewPosition);",
            "return directionalShadow(map, normal, viewPosition);",
        ])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn directionalShadow("), [
            "let fade = saturate((viewPosition.z - map.fadeStart) * map.fadeInverseLength);", "map.viewToLight * vec4f(viewPosition + normal * map.normalOffset, 1.0)", "let depth = lightClip.z - map.depthBias;",
        ])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn spotShadow("), ["map.viewToLight * vec4f(normal * (map.normalOffset * centre.w), 0.0)", "let depth = perspectiveShadowDepth(map, lightClip.w);"])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn pointShadow("), [
            "let reach = majorAxisLength(centre);", "map.viewToLight * vec4f(normal * (map.normalOffset * reach), 0.0)", "let depth = perspectiveShadowDepth(map, surfaceReach);",
            "let tapSpacing = map.filterStep * surfaceReach;",
        ])).toEqual([]);
        expect(missingFrom(LIT, ["return map.depthScale + map.depthOffset / (lightDistance * (FULLY_LIT - map.depthBias));"])).toEqual([]);
    });

    test("every light's diffuse and highlight are scaled by its own shadow, the primary directional's comes from the surface input, and a light without a map or shadows off samples nothing", () => {
        expect(NO_SHADOWED_LIGHT).toBe(0xFFFFFFFF);
        expect(missingFrom(wgslFunctionBody(LIT, "fn shadowVisibility("), ["if (index == NO_SHADOWED_LIGHT) {\n        return FULLY_LIT;\n    }"])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn shadowedLightIndex("), ["return sceneShadows.primaryLightIndex;"])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(LIT, "fn lightShadow("), [
            "if (index == shadowedLightIndex()) {\n        return input.shadow;\n    }\n    return lightShadowAt(index, input.viewNormal, input.viewPosition);",
        ])).toEqual([]);
        expect(missingFrom(LIT, [
            "    if (slot == NO_SHADOW_MAP_SLOT) {\n        return FULLY_LIT;\n    }", "let map = sceneShadows.maps[u32(slot)];",
            "if (i == shadowedLightIndex()) {\n                color *= shadow;\n            } else {\n                color *= lightShadowAt(i, normal, viewPosition);\n            }",
            "sums.diffuse += color * diffuse;",
            "let lobe = specularLobe(i, viewPosition, reflection, light);\n                sums.specular += color * highlight(normal, lobe.toLight, toCamera) * lobe.attenuation;",
            "surfaceInput.shadow = shadowVisibility(surfaceInput.viewNormal, input.viewPosition);\n    surfaceInput.lit = litColor(surfaceInput);",
            "let sums = shadowedLightSums(input.viewNormal, input.viewPosition, specular, input.shadow);",
        ])).toEqual([]);
    });

    test("the shadow caster shader declares its layout's binding and reads the position and model columns at the lit layout's locations and strides", () => {
        const casterUniforms = [...caster.SHADOW_CASTER_BIND_GROUP_LAYOUT.entries][0].buffer!;
        expect([undeclaredBindingsIn(SHADOW_CASTER_WGSL, caster.SHADOW_CASTER_BIND_GROUP, caster.SHADOW_CASTER_BIND_GROUP_LAYOUT), bindingsOf(caster.SHADOW_CASTER_BIND_GROUP_LAYOUT)])
            .toEqual([[], [caster.SHADOW_CASTER_UNIFORMS_BINDING]]);
        expect([casterUniforms.type, casterUniforms.hasDynamicOffset, casterUniforms.minBindingSize]).toEqual(["uniform", true, caster.SHADOW_CASTER_UNIFORM_BYTES]);
        expect([caster.SHADOW_CASTER_UNIFORM_BYTES, caster.SHADOW_CASTER_UNIFORM_STRIDE_BYTES]).toEqual([MAT4_FLOATS * FLOAT_BYTES, 256]);
        expect(wgslFieldNamesOf(SHADOW_CASTER_WGSL, "ShadowCaster")).toEqual(["worldToLightClip"]);
        const attributes = caster.SHADOW_CASTER_VERTEX_BUFFERS.flatMap(buffer => [...buffer.attributes]), litAttributes = lit.BASIC_LIT_VERTEX_BUFFERS.flatMap(buffer => [...buffer.attributes]);
        const locations = [lit.POSITION_LOCATION, ...[0, 1, 2, 3].map(column => INSTANCE_MATRIX_FIRST_LOCATION + column)];
        expect(attributes).toEqual(locations.map(location => litAttributes.find(attribute => attribute.shaderLocation === location)!));
        expect(caster.SHADOW_CASTER_VERTEX_BUFFERS.map(buffer => [buffer.arrayStride, buffer.stepMode])).toEqual(lit.BASIC_LIT_VERTEX_BUFFERS.map(buffer => [buffer.arrayStride, buffer.stepMode]));
        expect(missingFrom(SHADOW_CASTER_WGSL, [
            ...locations.map(location => `@location(${location})`), `fn ${caster.SHADOW_CASTER_VERTEX_ENTRY_POINT}(input: CasterVertex) -> @builtin(position) vec4f`,
            "return shadowCaster.worldToLightClip * (model * vec4f(input.position, 1.0));",
        ])).toEqual([]);
    });
});

describe("the overlay and post-process shaders", () => {
    test("the overlay shader declares its layout's bindings", () => {
        expect([undeclaredBindingsIn(OVERLAY.code, OVERLAY_BIND_GROUP, OVERLAY_BIND_GROUP_LAYOUT), bindingsOf(OVERLAY_BIND_GROUP_LAYOUT)]).toEqual([[], [OVERLAY_SAMPLER_BINDING, OVERLAY_TEXTURE_BINDING]]);
    });

    test("the colour space snippet takes the sRGB transfer constants from the TypeScript side", () => {
        expect(wrongConstantsIn(COLOR_SPACE_WGSL, "f32", {SRGB_ENCODED_LINEAR_LIMIT, SRGB_LINEAR_LIMIT, SRGB_LINEAR_SLOPE, SRGB_GAMMA, SRGB_OFFSET, SRGB_SCALE})).toEqual([]);
        expect(missingFrom(COLOR_SPACE_WGSL, [
            "let high = pow((encoded + SRGB_OFFSET) / SRGB_SCALE, vec3f(SRGB_GAMMA));", "return select(high, low, encoded <= vec3f(SRGB_ENCODED_LINEAR_LIMIT));",
            "let high = SRGB_SCALE * pow(linear, vec3f(1.0 / SRGB_GAMMA)) - SRGB_OFFSET;", "return select(high, low, linear <= vec3f(SRGB_LINEAR_LIMIT));",
        ])).toEqual([]);
    });

    test("the post-process shader declares its layouts' bindings, its uniforms, its entry points and its pipeline overrides", () => {
        expect(bindingsOf(layout.BLOOM_BIND_GROUP_LAYOUT)).toEqual([layout.POST_SAMPLER_BINDING, layout.POST_SOURCE_BINDING, layout.POST_UNIFORMS_BINDING]);
        expect(bindingsOf(layout.COMPOSITE_BIND_GROUP_LAYOUT)).toEqual([layout.POST_SAMPLER_BINDING, layout.POST_SOURCE_BINDING, layout.POST_UNIFORMS_BINDING, layout.POST_BLOOM_BINDING]);
        expect([...layout.COMPOSITE_BIND_GROUP_LAYOUT.entries].map(entry => [entry.visibility, entry.sampler?.type, entry.texture?.sampleType, entry.buffer?.type])).toEqual([
            [GPU_SHADER_STAGE.FRAGMENT, "filtering", undefined, undefined],
            [GPU_SHADER_STAGE.FRAGMENT, undefined, "float", undefined],
            [GPU_SHADER_STAGE.FRAGMENT, undefined, undefined, "uniform"],
            [GPU_SHADER_STAGE.FRAGMENT, undefined, "float", undefined],
        ]);
        expect(undeclaredBindingsIn(POST_PROCESS_WGSL, layout.POST_PROCESS_BIND_GROUP, layout.COMPOSITE_BIND_GROUP_LAYOUT)).toEqual([]);
        expect(missingFrom(POST_PROCESS_WGSL, [
            `@binding(${layout.POST_SOURCE_BINDING}) var postSource: texture_2d<f32>;`, `@binding(${layout.POST_BLOOM_BINDING}) var postBloom: texture_2d<f32>;`,
            `@vertex\nfn ${post.FULL_SCREEN_VERTEX_ENTRY_POINT}(@builtin(vertex_index) index: u32) -> FullScreenVertex`,
            ...[post.BLOOM_DOWNSAMPLE_ENTRY_POINT, post.BLOOM_UPSAMPLE_ENTRY_POINT, post.COMPOSITE_ENTRY_POINT].map(entryPoint => `@fragment\nfn ${entryPoint}(input: FullScreenVertex) -> @location(0) vec4f`),
            `override ${post.BLOOM_PREFILTER_OVERRIDE}: bool = false;`, `override ${post.TONE_MAPPING_OVERRIDE}: u32 = ACES_TONE_MAPPING_ID;`, `override ${post.ENCODE_SRGB_OUTPUT_OVERRIDE}: bool = true;`,
            COLOR_SPACE_WGSL,
        ])).toEqual([]);
        expect(wgslFieldNamesOf(POST_PROCESS_WGSL, "PostProcess")).toEqual(["exposure", "bloomIntensity", "bloomThreshold", "bloomKnee"]);
        expect([post.POST_EXPOSURE_OFFSET, post.POST_BLOOM_INTENSITY_OFFSET, post.POST_BLOOM_THRESHOLD_OFFSET, post.POST_BLOOM_KNEE_OFFSET, post.POST_PROCESS_UNIFORM_FLOATS % UNIFORM_STRUCT_ALIGNMENT_FLOATS])
            .toEqual([0, 1, 2, 3, 0]);
    });

    test("the post-process shader takes its tone-map and filter constants from the TypeScript side", () => {
        const {ACES_A, ACES_B, ACES_C, ACES_D, ACES_E, AGX_MIN_EV, AGX_MAX_EV, AGX_SMALLEST_INPUT, AGX_DISPLAY_GAMMA, BOX_AVERAGE, DOWNSAMPLE_OUTER_REACH_TEXELS, DOWNSAMPLE_INNER_REACH_TEXELS} = post;
        const {DOWNSAMPLE_CENTRE_WEIGHT, DOWNSAMPLE_CORNER_WEIGHT, TENT_REACH_TEXELS, TENT_CENTRE_WEIGHT, TENT_EDGE_WEIGHT, TENT_CORNER_WEIGHT, TENT_TOTAL_WEIGHT} = post;
        const {ACES_TONE_MAPPING_ID, AGX_TONE_MAPPING_ID, REINHARD_TONE_MAPPING_ID} = post;
        expect(wrongConstantsIn(POST_PROCESS_WGSL, "f32", {
            ACES_A, ACES_B, ACES_C, ACES_D, ACES_E, AGX_MIN_EV, AGX_MAX_EV, AGX_SMALLEST_INPUT, AGX_DISPLAY_GAMMA, BOX_AVERAGE, DOWNSAMPLE_OUTER_REACH_TEXELS, DOWNSAMPLE_INNER_REACH_TEXELS,
            DOWNSAMPLE_CENTRE_WEIGHT, DOWNSAMPLE_CORNER_WEIGHT, TENT_REACH_TEXELS, TENT_CENTRE_WEIGHT, TENT_EDGE_WEIGHT, TENT_CORNER_WEIGHT, TENT_TOTAL_WEIGHT,
            ...Object.fromEntries(post.AGX_CURVE_COEFFICIENTS.map((coefficient, power) => [`AGX_CURVE_${power}`, coefficient])),
        })).toEqual([]);
        expect(wrongConstantsIn(POST_PROCESS_WGSL, "u32", {ACES_TONE_MAPPING_ID, AGX_TONE_MAPPING_ID, REINHARD_TONE_MAPPING_ID})).toEqual([]);
        expect(missingFrom(POST_PROCESS_WGSL, [
            `const AGX_INSET: mat3x3f = mat3x3f(${post.AGX_INSET_COLUMNS.map(wgslFloat).join(", ")});`,
            `const AGX_OUTSET: mat3x3f = mat3x3f(${post.AGX_OUTSET_COLUMNS.map(wgslFloat).join(", ")});`,
            `const LUMA_WEIGHTS: vec3f = vec3f(${post.LUMA_WEIGHTS.map(wgslFloat).join(", ")});`,
        ])).toEqual([]);
        expect([DOWNSAMPLE_CENTRE_WEIGHT + DOWNSAMPLE_CORNER_WEIGHT * SIDES, TENT_CENTRE_WEIGHT + TENT_EDGE_WEIGHT * SIDES + TENT_CORNER_WEIGHT * SIDES]).toEqual([1, TENT_TOTAL_WEIGHT]);
    });

    test("the bloom downsample takes 13 taps in five boxes, Karis-weighted and thresholded only when prefiltering; the upsample is a 3x3 tent", () => {
        const downsample = wgslFunctionBody(POST_PROCESS_WGSL, `fn ${post.BLOOM_DOWNSAMPLE_ENTRY_POINT}(`), upsample = wgslFunctionBody(POST_PROCESS_WGSL, `fn ${post.BLOOM_UPSAMPLE_ENTRY_POINT}(`);
        const prefilter = downsample.slice(downsample.indexOf(`if (${post.BLOOM_PREFILTER_OVERRIDE}) {`), downsample.lastIndexOf("    return vec4f(centre"));
        expect([occurrences(downsample, "bloomTap(uv, texel,"), occurrences(downsample, ") * BOX_AVERAGE;"), occurrences(prefilter, "karisWeight("), occurrences(upsample, "bloomTap(uv, texel,")]).toEqual([13, 5, 5, 9]);
        expect(missingFrom(prefilter, ["return vec4f(prefiltered(weighted / totalWeight), 1.0);"])).toEqual([]);
        expect(missingFrom(downsample, ["return vec4f(centre * DOWNSAMPLE_CENTRE_WEIGHT + (topLeft + topRight + bottomLeft + bottomRight) * DOWNSAMPLE_CORNER_WEIGHT, 1.0);"])).toEqual([]);
        expect(missingFrom(upsample, ["(centre * TENT_CENTRE_WEIGHT + edges * TENT_EDGE_WEIGHT + corners * TENT_CORNER_WEIGHT) / TENT_TOTAL_WEIGHT"])).toEqual([]);
        expect(missingFrom(POST_PROCESS_WGSL, ["return 1.0 / (1.0 + dot(rgb, LUMA_WEIGHTS));"])).toEqual([]);
    });

    test("the composite adds the bloom to the scene, exposes, tone maps by the override and encodes to sRGB unless the canvas does", () => {
        expect(missingFrom(wgslFunctionBody(POST_PROCESS_WGSL, `fn ${post.COMPOSITE_ENTRY_POINT}(`), [
            "let mapped = toneMap(max((scene + bloom * post.bloomIntensity) * post.exposure, vec3f(0.0)));",
            `if (${post.ENCODE_SRGB_OUTPUT_OVERRIDE}) {\n        return vec4f(linearToDisplay(mapped), 1.0);\n    }\n    return vec4f(mapped, 1.0);`,
        ])).toEqual([]);
        expect(missingFrom(wgslFunctionBody(POST_PROCESS_WGSL, "fn toneMap("), [
            `if (${post.TONE_MAPPING_OVERRIDE} == AGX_TONE_MAPPING_ID) {\n        return agx(rgb);`, `if (${post.TONE_MAPPING_OVERRIDE} == REINHARD_TONE_MAPPING_ID) {\n        return reinhard(rgb);`,
            "return acesNarkowicz(rgb);",
        ])).toEqual([]);
    });
});

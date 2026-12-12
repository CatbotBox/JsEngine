export const SHADOW_CASTER_WGSL_TEMPLATE = `
struct ShadowCaster {
    worldToLightClip: mat4x4f,
}

@group({{SHADOW_CASTER_BIND_GROUP}}) @binding({{SHADOW_CASTER_UNIFORMS_BINDING}}) var<uniform> shadowCaster: ShadowCaster;

struct CasterVertex {
    @location({{POSITION_LOCATION}}) position: vec3f,
    @location({{MODEL_0_LOCATION}}) model0: vec4f,
    @location({{MODEL_1_LOCATION}}) model1: vec4f,
    @location({{MODEL_2_LOCATION}}) model2: vec4f,
    @location({{MODEL_3_LOCATION}}) model3: vec4f,
}

@vertex
fn {{SHADOW_CASTER_VERTEX_ENTRY_POINT}}(input: CasterVertex) -> @builtin(position) vec4f {
    let model = mat4x4f(input.model0, input.model1, input.model2, input.model3);
    return shadowCaster.worldToLightClip * (model * vec4f(input.position, 1.0));
}
`;

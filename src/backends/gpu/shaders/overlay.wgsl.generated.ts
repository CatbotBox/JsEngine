export const OVERLAY_WGSL_TEMPLATE = `
@group({{OVERLAY_BIND_GROUP}}) @binding({{OVERLAY_SAMPLER_BINDING}}) var overlaySampler: sampler;
@group({{OVERLAY_BIND_GROUP}}) @binding({{OVERLAY_TEXTURE_BINDING}}) var overlayTexture: texture_2d<f32>;

struct OverlayVertex {
    @builtin(position) clip: vec4f,
    @location(0) uv: vec2f,
}

@vertex
fn vertexMain(@builtin(vertex_index) index: u32) -> OverlayVertex {
    let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
    var output: OverlayVertex;
    output.clip = vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
    output.uv = vec2f(corner.x, 1.0 - corner.y);
    return output;
}

@fragment
fn fragmentMain(input: OverlayVertex) -> @location(0) vec4f {
    return textureSample(overlayTexture, overlaySampler, input.uv);
}
`;

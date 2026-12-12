export const WORLD_VIEW_WGSL_TEMPLATE = `
struct WorldViewRect {
    origin: vec2f,
    size: vec2f,
    canvas: vec2f,
}

@group({{WORLD_VIEW_BIND_GROUP}}) @binding({{WORLD_VIEW_TEXTURE_BINDING}}) var frameTexture: texture_2d<f32>;
@group({{WORLD_VIEW_BIND_GROUP}}) @binding({{WORLD_VIEW_RECT_BINDING}}) var<uniform> rect: WorldViewRect;

@vertex
fn vertexMain(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
    let corner = vec2f(f32(index & 1u), f32(index >> 1u));
    let px = rect.origin + corner * rect.size;
    return vec4f(px.x / rect.canvas.x * 2.0 - 1.0, 1.0 - px.y / rect.canvas.y * 2.0, 0.0, 1.0);
}

@fragment
fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
    let texels = textureDimensions(frameTexture);
    let texel = vec2u(max((position.xy - rect.origin) * vec2f(texels) / rect.size, vec2f(0.0)));
    return vec4f(textureLoad(frameTexture, min(texel, texels - vec2u(1u)), 0).rgb, 1.0);
}
`;

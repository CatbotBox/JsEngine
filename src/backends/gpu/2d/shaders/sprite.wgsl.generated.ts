export const SPRITE_WGSL_TEMPLATE = `
const DEPTH_EXTENT: f32 = f32({{SPRITE_DEPTH_EXTENT}});

struct SpriteFrame {
    framebufferSize: vec2f,
    renderScale: vec2f,
}

@group({{SPRITE_FRAME_BIND_GROUP}}) @binding({{SPRITE_FRAME_UNIFORMS_BINDING}}) var<uniform> spriteFrame: SpriteFrame;
@group({{SPRITE_PAGE_BIND_GROUP}}) @binding({{SPRITE_PAGE_TEXTURE_BINDING}}) var atlasPage: texture_2d<f32>;

struct SpriteInstance {
    @location({{SPRITE_RECT_LOCATION}}) rect: vec4f,
    @location({{SPRITE_ATLAS_LOCATION}}) atlas: vec4u,
    @location({{SPRITE_COLOR_LOCATION}}) color: vec4f,
    @location({{SPRITE_DEPTH_LOCATION}}) depth: f32,
}

struct SpriteVertex {
    @builtin(position) clip: vec4f,
    @location(0) @interpolate(flat) rect: vec4f,
    @location(1) @interpolate(flat) atlas: vec4u,
    @location(2) @interpolate(flat) color: vec4f,
}

@vertex
fn vertexMain(@builtin(vertex_index) index: u32, instance: SpriteInstance) -> SpriteVertex {
    var corners = array<vec2f, {{SPRITE_QUAD_VERTICES}}>(
        vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
        vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0),
    );
    let framebufferPx = instance.rect.xy + corners[index] * instance.rect.zw;
    let ndc = framebufferPx / spriteFrame.framebufferSize * 2.0 - 1.0;
    let depth = (clamp(instance.depth, -DEPTH_EXTENT, DEPTH_EXTENT) + DEPTH_EXTENT) / (2.0 * DEPTH_EXTENT);
    var output: SpriteVertex;
    output.clip = vec4f(ndc.x, -ndc.y, depth, 1.0);
    output.rect = instance.rect;
    output.atlas = instance.atlas;
    output.color = instance.color;
    return output;
}

@fragment
fn fragmentMain(input: SpriteVertex) -> @location(0) vec4f {
    let framebufferPx = vec2i(floor(input.clip.xy / spriteFrame.renderScale));
    let rectSize = vec2i(input.rect.zw);
    let local = framebufferPx - vec2i(input.rect.xy);
    if (any(local < vec2i(0)) || any(local >= rectSize)) {
        discard;
    }
    let texel = vec2u(local) * input.atlas.zw / vec2u(rectSize);
    let sampled = textureLoad(atlasPage, input.atlas.xy + texel, 0);
    let alpha = sampled.a * input.color.a;
    if (alpha <= 0.0) {
        discard;
    }
    return vec4f(sampled.rgb * input.color.rgb, alpha);
}
`;

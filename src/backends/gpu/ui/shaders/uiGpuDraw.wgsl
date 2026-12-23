struct UiFrame {
    framebufferSizePx: vec2f,
    framebufferPxPerCanvasPx: vec2f,
}

struct UiInstance {
    rectLeftTop: u32,
    rectRightBottom: u32,
    clipLeftTop: u32,
    clipRightBottom: u32,
    color: u32,
    kindAndEdges: u32,
    thicknessPx: u32,
    outerRadiusPx: f32,
    innerRadiusPx: f32,
    atlasOrigin: u32,
    textureSize: u32,
    lineWidthPx: f32,
}

struct UiShaded {
    @builtin(position) position: vec4f,
    @location(0) @interpolate(flat) rect: vec4f,
    @location(1) @interpolate(flat) clip: vec4f,
    @location(2) @interpolate(flat) color: vec4f,
    @location(3) @interpolate(flat) radii: vec2f,
    @location(4) @interpolate(flat) kindAndEdges: u32,
    @location(5) @interpolate(flat) thicknessPx: u32,
    @location(6) @interpolate(flat) atlasOrigin: vec2f,
    @location(7) @interpolate(flat) textureSize: vec2u,
    @location(8) @interpolate(flat) lineEnds: vec4f,
    @location(9) @interpolate(flat) lineWidthPx: f32,
}

@group({{UI_GPU_BIND_GROUP}}) @binding({{UI_GPU_FRAME_BINDING}}) var<uniform> frame: UiFrame;
@group({{UI_GPU_BIND_GROUP}}) @binding({{UI_GPU_INSTANCES_BINDING}}) var<storage, read> instances: array<UiInstance>;
@group({{UI_GPU_BIND_GROUP}}) @binding({{UI_GPU_GLYPH_ATLAS_BINDING}}) var glyphAtlas: texture_2d<f32>;
@group({{UI_GPU_TEXTURE_BIND_GROUP}}) @binding({{UI_GPU_IMAGE_TEXTURE_BINDING}}) var imageTexture: texture_2d<f32>;

const UI_GPU_FILL: u32 = {{UI_GPU_FILL}}u;
const UI_GPU_ROUNDED_FILL: u32 = {{UI_GPU_ROUNDED_FILL}}u;
const UI_GPU_GLYPH: u32 = {{UI_GPU_GLYPH}}u;
const UI_GPU_IMAGE: u32 = {{UI_GPU_IMAGE}}u;
const UI_GPU_LINE: u32 = {{UI_GPU_LINE}}u;
const UI_GPU_WORLD_VIEW: u32 = {{UI_GPU_WORLD_VIEW}}u;
const UI_GPU_KIND_BITS: u32 = {{UI_GPU_KIND_BITS}}u;
const UI_GPU_KIND_MASK: u32 = {{UI_GPU_KIND_MASK}}u;
const UI_GPU_EDGE_LEFT: u32 = {{UI_GPU_EDGE_LEFT}}u;
const UI_GPU_EDGE_TOP: u32 = {{UI_GPU_EDGE_TOP}}u;
const UI_GPU_EDGE_RIGHT: u32 = {{UI_GPU_EDGE_RIGHT}}u;
const UI_GPU_EDGE_BOTTOM: u32 = {{UI_GPU_EDGE_BOTTOM}}u;
const HALF: f32 = {{HALF}};
const HALF_PIXEL: f32 = {{HALF_PIXEL}};
const HALF_WORD_BITS: u32 = {{HALF_WORD_BITS}}u;
const HALF_WORD_MASK: u32 = {{HALF_WORD_MASK}}u;
const CHANNEL_MAX: f32 = {{CHANNEL_MAX}};
const MAX_SAMPLES_PER_AXIS: u32 = {{MAX_SAMPLES_PER_AXIS}}u;

fn lowHalf(word: u32) -> f32 {
    return f32(bitcast<i32>(word << HALF_WORD_BITS) >> HALF_WORD_BITS);
}

fn highHalf(word: u32) -> f32 {
    return f32(bitcast<i32>(word) >> HALF_WORD_BITS);
}

fn edgesOf(leftTop: u32, rightBottom: u32) -> vec4f {
    return vec4f(lowHalf(leftTop), highHalf(leftTop), lowHalf(rightBottom), highHalf(rightBottom));
}

fn lineEndsOf(instance: UiInstance) -> vec4f {
    return vec4f(instance.outerRadiusPx, instance.innerRadiusPx, bitcast<f32>(instance.atlasOrigin), bitcast<f32>(instance.textureSize));
}

fn roundedRectDistance(px: vec2f, rect: vec4f, radiusPx: f32) -> f32 {
    let centre = (rect.xy + rect.zw) * HALF;
    let halfSize = (rect.zw - rect.xy) * HALF;
    let q = abs(px - centre) - halfSize + vec2f(radiusPx);
    return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radiusPx;
}

fn coverageOf(distancePx: f32) -> f32 {
    return clamp(HALF_PIXEL - distancePx, 0.0, 1.0);
}

fn insetOf(edges: u32, edge: u32, thicknessPx: f32) -> f32 {
    return select(0.0, thicknessPx, (edges & edge) != 0u);
}

fn innerRectOf(rect: vec4f, thicknessPx: f32, edges: u32) -> vec4f {
    return rect + vec4f(insetOf(edges, UI_GPU_EDGE_LEFT, thicknessPx), insetOf(edges, UI_GPU_EDGE_TOP, thicknessPx),
        -insetOf(edges, UI_GPU_EDGE_RIGHT, thicknessPx), -insetOf(edges, UI_GPU_EDGE_BOTTOM, thicknessPx));
}

fn shapeCoverage(shaded: UiShaded, px: vec2f) -> f32 {
    let kind = shaded.kindAndEdges & UI_GPU_KIND_MASK;
    if (kind == UI_GPU_FILL) {
        return 1.0;
    }
    let outer = coverageOf(roundedRectDistance(px, shaded.rect, shaded.radii.x));
    if (kind == UI_GPU_ROUNDED_FILL) {
        return outer;
    }
    let inner = innerRectOf(shaded.rect, f32(shaded.thicknessPx), shaded.kindAndEdges >> UI_GPU_KIND_BITS);
    if (any(inner.xy >= inner.zw)) {
        return outer;
    }
    return outer * (1.0 - coverageOf(roundedRectDistance(px, inner, shaded.radii.y)));
}

fn segmentDistance(px: vec2f, ends: vec4f) -> f32 {
    let along = ends.zw - ends.xy;
    let offset = px - ends.xy;
    let lengthSquared = dot(along, along);
    let reach = select(0.0, clamp(dot(offset, along) / lengthSquared, 0.0, 1.0), lengthSquared > 0.0);
    return length(offset - along * reach);
}

fn capsuleCoverage(px: vec2f, ends: vec4f, widthPx: f32) -> f32 {
    return coverageOf(segmentDistance(px, ends) - widthPx * HALF);
}

fn glyphTexel(px: vec2f, rect: vec4f, atlasOrigin: vec2f) -> vec2i {
    return vec2i(floor(px - rect.xy) + atlasOrigin);
}

fn coverageAt(shaded: UiShaded, px: vec2f) -> f32 {
    let kind = shaded.kindAndEdges & UI_GPU_KIND_MASK;
    if (kind == UI_GPU_GLYPH) {
        return textureLoad(glyphAtlas, glyphTexel(px, shaded.rect, shaded.atlasOrigin), 0).r;
    }
    if (kind == UI_GPU_LINE) {
        return capsuleCoverage(px, shaded.lineEnds, shaded.lineWidthPx);
    }
    return shapeCoverage(shaded, px);
}

fn imageTexel(px: vec2f, rect: vec4f, textureSize: vec2u) -> vec2i {
    let offset = vec2u(floor(px - rect.xy));
    let destinationSize = vec2u(rect.zw - rect.xy);
    return vec2i(offset * textureSize / destinationSize);
}

fn worldViewTexel(px: vec2f, rect: vec4f, textureSize: vec2u) -> vec2i {
    let texel = vec2u(max((px - rect.xy) * vec2f(textureSize) / (rect.zw - rect.xy), vec2f(0.0)));
    return vec2i(min(texel, textureSize - vec2u(1u)));
}

fn worldViewColor(px: vec2f, rect: vec4f, textureSize: vec2u) -> vec3f {
    let texelsPerPx = vec2f(textureSize) / (rect.zw - rect.xy);
    if (all(texelsPerPx <= vec2f(1.0))) {
        return textureLoad(imageTexture, worldViewTexel(px, rect, textureSize), 0).rgb;
    }
    let samples = min(vec2u(ceil(texelsPerPx)), vec2u(MAX_SAMPLES_PER_AXIS));
    var sum = vec3f(0.0);
    for (var row = 0u; row < samples.y; row++) {
        for (var column = 0u; column < samples.x; column++) {
            let offset = (vec2f(vec2u(column, row)) + vec2f(HALF)) / vec2f(samples) - vec2f(HALF);
            sum += textureLoad(imageTexture, worldViewTexel(px + offset, rect, textureSize), 0).rgb;
        }
    }
    return sum / f32(samples.x * samples.y);
}

fn tintedTexel(texel: vec4f, tint: vec4f) -> vec4f {
    return vec4f(round(texel.rgb * tint.rgb * CHANNEL_MAX) / CHANNEL_MAX, texel.a * tint.a);
}

fn colorAt(shaded: UiShaded, px: vec2f) -> vec4f {
    let kind = shaded.kindAndEdges & UI_GPU_KIND_MASK;
    if (kind == UI_GPU_IMAGE) {
        return tintedTexel(textureLoad(imageTexture, imageTexel(px, shaded.rect, shaded.textureSize), 0), shaded.color);
    }
    if (kind == UI_GPU_WORLD_VIEW) {
        return vec4f(worldViewColor(px, shaded.rect, shaded.textureSize), 1.0);
    }
    return vec4f(shaded.color.rgb, shaded.color.a * coverageAt(shaded, px));
}

@vertex
fn vertexMain(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> UiShaded {
    let instance = instances[index];
    let rect = edgesOf(instance.rectLeftTop, instance.rectRightBottom);
    let clip = edgesOf(instance.clipLeftTop, instance.clipRightBottom);
    let visibleMin = max(rect.xy, clip.xy);
    let visibleMax = max(min(rect.zw, clip.zw), visibleMin);
    let px = mix(visibleMin, visibleMax, vec2f(f32(vertex & 1u), f32(vertex >> 1u)));
    var shaded: UiShaded;
    shaded.position = vec4f(px.x / frame.framebufferSizePx.x * 2.0 - 1.0, 1.0 - px.y / frame.framebufferSizePx.y * 2.0, 0.0, 1.0);
    shaded.rect = rect;
    shaded.clip = clip;
    shaded.color = unpack4x8unorm(instance.color);
    shaded.radii = vec2f(instance.outerRadiusPx, instance.innerRadiusPx);
    shaded.kindAndEdges = instance.kindAndEdges;
    shaded.thicknessPx = instance.thicknessPx;
    shaded.atlasOrigin = vec2f(lowHalf(instance.atlasOrigin), highHalf(instance.atlasOrigin));
    shaded.textureSize = vec2u(instance.textureSize & HALF_WORD_MASK, instance.textureSize >> HALF_WORD_BITS);
    shaded.lineEnds = lineEndsOf(instance);
    shaded.lineWidthPx = instance.lineWidthPx;
    return shaded;
}

@fragment
fn fragmentMain(shaded: UiShaded) -> @location(0) vec4f {
    let px = shaded.position.xy * frame.framebufferPxPerCanvasPx;
    if (any(px < shaded.clip.xy) || any(px >= shaded.clip.zw)) {
        discard;
    }
    let color = colorAt(shaded, px);
    if (color.a <= 0.0) {
        discard;
    }
    return color;
}

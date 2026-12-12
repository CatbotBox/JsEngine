export const POST_PROCESS_WGSL_TEMPLATE = `
const ACES_A: f32 = {{ACES_A}};
const ACES_B: f32 = {{ACES_B}};
const ACES_C: f32 = {{ACES_C}};
const ACES_D: f32 = {{ACES_D}};
const ACES_E: f32 = {{ACES_E}};
const AGX_MIN_EV: f32 = {{AGX_MIN_EV}};
const AGX_MAX_EV: f32 = {{AGX_MAX_EV}};
const AGX_SMALLEST_INPUT: f32 = {{AGX_SMALLEST_INPUT}};
const AGX_DISPLAY_GAMMA: f32 = {{AGX_DISPLAY_GAMMA}};
const AGX_INSET: mat3x3f = mat3x3f({{AGX_INSET_COLUMNS}});
const AGX_OUTSET: mat3x3f = mat3x3f({{AGX_OUTSET_COLUMNS}});
const AGX_CURVE_0: f32 = {{AGX_CURVE_0}};
const AGX_CURVE_1: f32 = {{AGX_CURVE_1}};
const AGX_CURVE_2: f32 = {{AGX_CURVE_2}};
const AGX_CURVE_3: f32 = {{AGX_CURVE_3}};
const AGX_CURVE_4: f32 = {{AGX_CURVE_4}};
const AGX_CURVE_5: f32 = {{AGX_CURVE_5}};
const AGX_CURVE_6: f32 = {{AGX_CURVE_6}};
const LUMA_WEIGHTS: vec3f = vec3f({{LUMA_WEIGHTS}});
const DOWNSAMPLE_OUTER_REACH_TEXELS: f32 = {{DOWNSAMPLE_OUTER_REACH_TEXELS}};
const DOWNSAMPLE_INNER_REACH_TEXELS: f32 = {{DOWNSAMPLE_INNER_REACH_TEXELS}};
const DOWNSAMPLE_CENTRE_WEIGHT: f32 = {{DOWNSAMPLE_CENTRE_WEIGHT}};
const DOWNSAMPLE_CORNER_WEIGHT: f32 = {{DOWNSAMPLE_CORNER_WEIGHT}};
const BOX_AVERAGE: f32 = {{BOX_AVERAGE}};
const TENT_REACH_TEXELS: f32 = {{TENT_REACH_TEXELS}};
const TENT_CENTRE_WEIGHT: f32 = {{TENT_CENTRE_WEIGHT}};
const TENT_EDGE_WEIGHT: f32 = {{TENT_EDGE_WEIGHT}};
const TENT_CORNER_WEIGHT: f32 = {{TENT_CORNER_WEIGHT}};
const TENT_TOTAL_WEIGHT: f32 = {{TENT_TOTAL_WEIGHT}};
const SMALLEST_BLOOM_BRIGHTNESS: f32 = {{SMALLEST_BLOOM_BRIGHTNESS}};
const SOURCE_MIP_LEVEL: f32 = {{SOURCE_MIP_LEVEL}};
const KNEE_HALF: f32 = {{KNEE_HALF}};
const KNEE_DOUBLE: f32 = {{KNEE_DOUBLE}};
const ACES_TONE_MAPPING_ID: u32 = {{ACES_TONE_MAPPING_ID}};
const AGX_TONE_MAPPING_ID: u32 = {{AGX_TONE_MAPPING_ID}};
const REINHARD_TONE_MAPPING_ID: u32 = {{REINHARD_TONE_MAPPING_ID}};

override {{BLOOM_PREFILTER_OVERRIDE}}: bool = false;
override {{TONE_MAPPING_OVERRIDE}}: u32 = ACES_TONE_MAPPING_ID;
override {{ENCODE_SRGB_OUTPUT_OVERRIDE}}: bool = true;
{{COLOR_SPACE_WGSL}}
struct PostProcess {
    exposure: f32,
    bloomIntensity: f32,
    bloomThreshold: f32,
    bloomKnee: f32,
}

@group({{POST_PROCESS_BIND_GROUP}}) @binding({{POST_SAMPLER_BINDING}}) var postSampler: sampler;
@group({{POST_PROCESS_BIND_GROUP}}) @binding({{POST_SOURCE_BINDING}}) var postSource: texture_2d<f32>;
@group({{POST_PROCESS_BIND_GROUP}}) @binding({{POST_UNIFORMS_BINDING}}) var<uniform> post: PostProcess;
@group({{POST_PROCESS_BIND_GROUP}}) @binding({{POST_BLOOM_BINDING}}) var postBloom: texture_2d<f32>;

struct FullScreenVertex {
    @builtin(position) clip: vec4f,
    @location(0) uv: vec2f,
}

@vertex
fn {{FULL_SCREEN_VERTEX_ENTRY_POINT}}(@builtin(vertex_index) index: u32) -> FullScreenVertex {
    let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
    var output: FullScreenVertex;
    output.clip = vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
    output.uv = vec2f(corner.x, 1.0 - corner.y);
    return output;
}

fn sourceTexel() -> vec2f {
    return 1.0 / vec2f(textureDimensions(postSource));
}

fn bloomTap(uv: vec2f, texel: vec2f, x: f32, y: f32) -> vec3f {
    return textureSampleLevel(postSource, postSampler, uv + texel * vec2f(x, y), SOURCE_MIP_LEVEL).rgb;
}

fn karisWeight(rgb: vec3f) -> f32 {
    return 1.0 / (1.0 + dot(rgb, LUMA_WEIGHTS));
}

fn bloomExcess(brightness: f32) -> f32 {
    let over = max(brightness - post.bloomThreshold, 0.0);
    if (over >= post.bloomKnee) {
        return over - post.bloomKnee * KNEE_HALF;
    }
    return over * over / (post.bloomKnee * KNEE_DOUBLE);
}

fn prefiltered(rgb: vec3f) -> vec3f {
    let brightness = max(rgb.r, max(rgb.g, rgb.b));
    return rgb * (bloomExcess(brightness) / max(brightness, SMALLEST_BLOOM_BRIGHTNESS));
}

@fragment
fn {{BLOOM_DOWNSAMPLE_ENTRY_POINT}}(input: FullScreenVertex) -> @location(0) vec4f {
    let texel = sourceTexel();
    let uv = input.uv;
    let outer = DOWNSAMPLE_OUTER_REACH_TEXELS;
    let inner = DOWNSAMPLE_INNER_REACH_TEXELS;
    let a = bloomTap(uv, texel, -outer, -outer);
    let b = bloomTap(uv, texel, 0.0, -outer);
    let c = bloomTap(uv, texel, outer, -outer);
    let d = bloomTap(uv, texel, -outer, 0.0);
    let e = bloomTap(uv, texel, 0.0, 0.0);
    let f = bloomTap(uv, texel, outer, 0.0);
    let g = bloomTap(uv, texel, -outer, outer);
    let h = bloomTap(uv, texel, 0.0, outer);
    let i = bloomTap(uv, texel, outer, outer);
    let j = bloomTap(uv, texel, -inner, -inner);
    let k = bloomTap(uv, texel, inner, -inner);
    let l = bloomTap(uv, texel, -inner, inner);
    let m = bloomTap(uv, texel, inner, inner);
    let centre = (j + k + l + m) * BOX_AVERAGE;
    let topLeft = (a + b + d + e) * BOX_AVERAGE;
    let topRight = (b + c + e + f) * BOX_AVERAGE;
    let bottomLeft = (d + e + g + h) * BOX_AVERAGE;
    let bottomRight = (e + f + h + i) * BOX_AVERAGE;
    if ({{BLOOM_PREFILTER_OVERRIDE}}) {
        let centreWeight = DOWNSAMPLE_CENTRE_WEIGHT * karisWeight(centre);
        let topLeftWeight = DOWNSAMPLE_CORNER_WEIGHT * karisWeight(topLeft);
        let topRightWeight = DOWNSAMPLE_CORNER_WEIGHT * karisWeight(topRight);
        let bottomLeftWeight = DOWNSAMPLE_CORNER_WEIGHT * karisWeight(bottomLeft);
        let bottomRightWeight = DOWNSAMPLE_CORNER_WEIGHT * karisWeight(bottomRight);
        let weighted = centre * centreWeight + topLeft * topLeftWeight + topRight * topRightWeight
            + bottomLeft * bottomLeftWeight + bottomRight * bottomRightWeight;
        let totalWeight = centreWeight + topLeftWeight + topRightWeight + bottomLeftWeight + bottomRightWeight;
        return vec4f(prefiltered(weighted / totalWeight), 1.0);
    }
    return vec4f(centre * DOWNSAMPLE_CENTRE_WEIGHT + (topLeft + topRight + bottomLeft + bottomRight) * DOWNSAMPLE_CORNER_WEIGHT, 1.0);
}

@fragment
fn {{BLOOM_UPSAMPLE_ENTRY_POINT}}(input: FullScreenVertex) -> @location(0) vec4f {
    let texel = sourceTexel();
    let uv = input.uv;
    let reach = TENT_REACH_TEXELS;
    let corners = bloomTap(uv, texel, -reach, -reach) + bloomTap(uv, texel, reach, -reach)
        + bloomTap(uv, texel, -reach, reach) + bloomTap(uv, texel, reach, reach);
    let edges = bloomTap(uv, texel, 0.0, -reach) + bloomTap(uv, texel, -reach, 0.0)
        + bloomTap(uv, texel, reach, 0.0) + bloomTap(uv, texel, 0.0, reach);
    let centre = bloomTap(uv, texel, 0.0, 0.0);
    return vec4f((centre * TENT_CENTRE_WEIGHT + edges * TENT_EDGE_WEIGHT + corners * TENT_CORNER_WEIGHT) / TENT_TOTAL_WEIGHT, 1.0);
}

fn acesNarkowicz(rgb: vec3f) -> vec3f {
    return saturate((rgb * (ACES_A * rgb + ACES_B)) / (rgb * (ACES_C * rgb + ACES_D) + ACES_E));
}

fn agxContrast(x: vec3f) -> vec3f {
    return ((((((AGX_CURVE_6 * x + AGX_CURVE_5) * x + AGX_CURVE_4) * x + AGX_CURVE_3) * x + AGX_CURVE_2) * x + AGX_CURVE_1) * x) + AGX_CURVE_0;
}

fn agx(rgb: vec3f) -> vec3f {
    let inset = AGX_INSET * max(rgb, vec3f(0.0));
    let encoded = (clamp(log2(max(inset, vec3f(AGX_SMALLEST_INPUT))), vec3f(AGX_MIN_EV), vec3f(AGX_MAX_EV)) - AGX_MIN_EV) / (AGX_MAX_EV - AGX_MIN_EV);
    let outset = AGX_OUTSET * agxContrast(encoded);
    return saturate(pow(max(outset, vec3f(0.0)), vec3f(AGX_DISPLAY_GAMMA)));
}

fn reinhard(rgb: vec3f) -> vec3f {
    return rgb / (1.0 + rgb);
}

fn toneMap(rgb: vec3f) -> vec3f {
    if ({{TONE_MAPPING_OVERRIDE}} == AGX_TONE_MAPPING_ID) {
        return agx(rgb);
    }
    if ({{TONE_MAPPING_OVERRIDE}} == REINHARD_TONE_MAPPING_ID) {
        return reinhard(rgb);
    }
    return acesNarkowicz(rgb);
}

@fragment
fn {{COMPOSITE_ENTRY_POINT}}(input: FullScreenVertex) -> @location(0) vec4f {
    let scene = textureSampleLevel(postSource, postSampler, input.uv, SOURCE_MIP_LEVEL).rgb;
    let bloom = textureSampleLevel(postBloom, postSampler, input.uv, SOURCE_MIP_LEVEL).rgb;
    let mapped = toneMap(max((scene + bloom * post.bloomIntensity) * post.exposure, vec3f(0.0)));
    if ({{ENCODE_SRGB_OUTPUT_OVERRIDE}}) {
        return vec4f(linearToDisplay(mapped), 1.0);
    }
    return vec4f(mapped, 1.0);
}
`;

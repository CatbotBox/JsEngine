const GLASS_HALF: f32 = 0.5;
const GLASS_INDEX_RATIO: f32 = 0.66;
const GLASS_BASE_REFLECTANCE: f32 = 0.05;
const GLASS_FRESNEL_POWER: f32 = 5.0;
const GLASS_MARCH_STEPS: i32 = 40;
const GLASS_STEP_OPACITY: f32 = 0.42;
const GLASS_DITHER_SCALE: f32 = 52.9829189;
const GLASS_DITHER_STEP: vec2f = vec2f(0.06711056, 0.00583715);
const GLASS_CENTRE_NUDGE: f32 = 1e-4;
const GLASS_TURN: f32 = 6.2831853;
const GLASS_RIBBONS: f32 = 3.0;
const GLASS_TWIST: f32 = 0.95;
const GLASS_RIBBON_HALF_TURN: f32 = 0.05;
const GLASS_RIBBON_WIDTH: vec2f = vec2f(0.75, 0.5);
const GLASS_RIBBON_EDGE: vec2f = vec2f(0.2, 1.25);
const GLASS_RIBBON_SATURATION: f32 = 1.4;
const GLASS_RIBBON_ORANGE: vec3f = vec3f(1.0, 0.24, 0.05);
const GLASS_RIBBON_BLUE: vec3f = vec3f(0.03, 0.4, 0.98);
const GLASS_RIBBON_GOLD: vec3f = vec3f(1.0, 0.7, 0.04);
const GLASS_ORANGE_BELOW: f32 = 0.5;
const GLASS_BLUE_BELOW: f32 = 1.5;
const GLASS_CLEAR_COLOR: vec3f = vec3f(0.97, 0.98, 1.0);
const GLASS_CORE_RADIUS: f32 = 0.76;
const GLASS_CORE_FADE: vec2f = vec2f(0.2, 0.04);
const GLASS_AXIS_FADE: vec2f = vec2f(0.03, 0.16);
const GLASS_VEIL_FADE: vec2f = vec2f(0.05, 0.6);
const GLASS_VEIL_OPACITY: f32 = 0.1;
const GLASS_DEPTH_LIGHT: vec2f = vec2f(0.62, 0.38);
const GLASS_SHADOWED_LIGHT: f32 = 0.45;
const GLASS_INNER_LIGHT: f32 = 0.72;
const GLASS_GROUND_LIGHT: vec2f = vec2f(0.9, 0.42);
const GLASS_BODY_GLOW: vec3f = vec3f(0.05, 0.075, 0.1);
const GLASS_FOCUS_PLACE: vec3f = vec3f(0.55, 0.75, 0.0);
const GLASS_FOCUS_POWER: f32 = 14.0;
const GLASS_FOCUS_COLOR: vec3f = vec3f(1.0, 0.93, 0.8);
const GLASS_FOCUS_STRENGTH: f32 = 0.5;
const GLASS_MIRRORED_GROUND: f32 = 0.5;
const GLASS_MIRRORED_SKY: f32 = 1.9;
const GLASS_SKY_GLOW: f32 = 0.1;
const GLASS_HORIZON: vec2f = vec2f(0.35, 0.95);
const GLASS_RIM_SHADE: f32 = 0.5;
const GLASS_RIM: vec2f = vec2f(0.5, 0.97);
const GLASS_WINDOW_HALF: vec2f = vec2f(0.36, 0.24);
const GLASS_WINDOW_SOFTNESS: f32 = 0.12;
const GLASS_WINDOW_PLACE: vec3f = vec3f(0.18, 0.62, 0.0);
const GLASS_WINDOW_STRENGTH: f32 = 0.95;
const GLASS_GLINT_PLACE: vec3f = vec3f(-0.9, 0.5, 0.0);
const GLASS_GLINT_POWER: f32 = 60.0;
const GLASS_GLINT_STRENGTH: f32 = 0.18;

fn glassDither(pixel: vec2f) -> f32 {
    return fract(GLASS_DITHER_SCALE * fract(dot(pixel, GLASS_DITHER_STEP)));
}

fn glassTurned(rotation: vec4f, v: vec3f) -> vec3f {
    return v + 2.0 * cross(rotation.xyz, cross(rotation.xyz, v) + rotation.w * v);
}

fn glassRibbonColor(ribbon: f32) -> vec3f {
    if (ribbon < GLASS_ORANGE_BELOW) {
        return GLASS_RIBBON_ORANGE;
    }
    if (ribbon < GLASS_BLUE_BELOW) {
        return GLASS_RIBBON_BLUE;
    }
    return GLASS_RIBBON_GOLD;
}

fn glassInterior(point: vec3f) -> vec4f {
    let radius = length(point.xz);
    let turn = atan2(point.z, point.x) / GLASS_TURN + point.y * GLASS_TWIST / GLASS_TURN + 1.0;
    let sector = turn * GLASS_RIBBONS;
    let fromRibbon = abs(fract(sector) - GLASS_HALF) / GLASS_RIBBONS;
    let width = GLASS_RIBBON_HALF_TURN * (GLASS_RIBBON_WIDTH.x + GLASS_RIBBON_WIDTH.y * radius);
    let body = 1.0 - smoothstep(GLASS_CORE_RADIUS - GLASS_CORE_FADE.x, GLASS_CORE_RADIUS + GLASS_CORE_FADE.y, length(point));
    let across = 1.0 - smoothstep(width * GLASS_RIBBON_EDGE.x, width * GLASS_RIBBON_EDGE.y, fromRibbon);
    let sheet = across * smoothstep(GLASS_AXIS_FADE.x, GLASS_AXIS_FADE.y, radius) * body;
    let veil = (1.0 - smoothstep(GLASS_VEIL_FADE.x, GLASS_VEIL_FADE.y, length(point))) * GLASS_VEIL_OPACITY;
    let ribbon = floor(sector) - GLASS_RIBBONS * floor(floor(sector) / GLASS_RIBBONS);
    let color = mix(GLASS_CLEAR_COLOR, glassRibbonColor(ribbon), saturate(sheet * GLASS_RIBBON_SATURATION));
    return vec4f(color, max(sheet, veil));
}

fn glassWindow(direction: vec3f, toLight: vec3f) -> f32 {
    let across = normalize(cross(vec3f(0.0, 1.0, 0.0), toLight));
    let along = cross(toLight, across);
    let facing = dot(direction, toLight);
    let offset = abs(vec2f(dot(direction, across), dot(direction, along)));
    let inside = 1.0 - smoothstep(GLASS_WINDOW_HALF - vec2f(GLASS_WINDOW_SOFTNESS), GLASS_WINDOW_HALF, offset);
    return inside.x * inside.y * step(0.0, facing);
}

fn surface(input: SurfaceInput) -> vec4f {
    let rotation = vec4f(input.params[0], input.params[1], input.params[2], input.params[3]);
    let ground = vec3f(input.params[4], input.params[5], input.params[6]);
    let toObject = vec4f(-rotation.xyz, rotation.w);
    let normal = input.viewNormal;
    let toCamera = input.toCamera;
    let light = sceneLight(0u, input.viewPosition);
    let lightColor = light.color * mix(GLASS_SHADOWED_LIGHT, 1.0, input.shadow);
    let inward = refract(-toCamera, normal, GLASS_INDEX_RATIO);
    let path = -2.0 * dot(normal, inward);
    var color = vec3f(0.0);
    var clear = 1.0;
    let offset = glassDither(input.pixelPosition);
    for (var i = 0; i < GLASS_MARCH_STEPS; i++) {
        let along = path * (f32(i) + offset) / f32(GLASS_MARCH_STEPS);
        let point = normal + inward * along;
        let sample = glassInterior(glassTurned(toObject, point));
        let opacity = sample.a * GLASS_STEP_OPACITY * path;
        let towardLight = dot(normalize(point + vec3f(GLASS_CENTRE_NUDGE)), light.toLight);
        let depthLight = GLASS_DEPTH_LIGHT.x + GLASS_DEPTH_LIGHT.y * saturate(towardLight * GLASS_HALF + GLASS_HALF);
        color += clear * opacity * sample.rgb * depthLight;
        clear *= 1.0 - opacity;
    }
    let exitNormal = normalize(normal + inward * path);
    let focus = pow(saturate(dot(exitNormal, -normalize(light.toLight + GLASS_FOCUS_PLACE))), GLASS_FOCUS_POWER);
    let brightness = ambientLight() + lightColor * GLASS_INNER_LIGHT;
    color *= brightness;
    let groundLight = ambientLight() * GLASS_GROUND_LIGHT.x + lightColor * GLASS_GROUND_LIGHT.y;
    color += clear * (ground * groundLight + GLASS_BODY_GLOW);
    color += lightColor * focus * GLASS_FOCUS_COLOR * GLASS_FOCUS_STRENGTH * clear;
    let facing = saturate(dot(normal, toCamera));
    let fresnel = GLASS_BASE_REFLECTANCE + (1.0 - GLASS_BASE_REFLECTANCE) * pow(1.0 - facing, GLASS_FRESNEL_POWER);
    let mirrored = reflect(-toCamera, normal);
    let skyward = saturate(-mirrored.z * GLASS_HALF + GLASS_HALF);
    let sky = ambientLight() * GLASS_MIRRORED_SKY + vec3f(GLASS_SKY_GLOW);
    let surroundings = mix(ground * GLASS_MIRRORED_GROUND, sky, smoothstep(GLASS_HORIZON.x, GLASS_HORIZON.y, skyward));
    color = mix(color, surroundings, fresnel);
    color *= mix(1.0, GLASS_RIM_SHADE, smoothstep(GLASS_RIM.x, GLASS_RIM.y, 1.0 - facing));
    color += lightColor * glassWindow(mirrored, normalize(light.toLight + GLASS_WINDOW_PLACE)) * GLASS_WINDOW_STRENGTH;
    let glint = pow(saturate(dot(mirrored, normalize(light.toLight + GLASS_GLINT_PLACE))), GLASS_GLINT_POWER);
    color += lightColor * glint * GLASS_GLINT_STRENGTH;
    return vec4f(color * input.tint.rgb, 1.0);
}

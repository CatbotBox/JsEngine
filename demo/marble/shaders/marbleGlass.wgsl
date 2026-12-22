const GLASS_INDEX_RATIO: f32 = 0.66;
const GLASS_BASE_REFLECTANCE: f32 = 0.05;
const GLASS_MARCH_STEPS: i32 = 40;
const GLASS_STEP_OPACITY: f32 = 0.42;
const GLASS_TURN: f32 = 6.2831853;
const GLASS_RIBBONS: f32 = 3.0;
const GLASS_TWIST: f32 = 0.95;
const GLASS_RIBBON_HALF_TURN: f32 = 0.05;
const GLASS_CORE_RADIUS: f32 = 0.76;
const GLASS_WINDOW_HALF: vec2f = vec2f(0.36, 0.24);
const GLASS_WINDOW_SOFTNESS: f32 = 0.12;
const GLASS_WINDOW_PLACE: vec3f = vec3f(0.18, 0.62, 0.0);

fn glassDither(pixel: vec2f) -> f32 {
    return fract(52.9829189 * fract(dot(pixel, vec2f(0.06711056, 0.00583715))));
}

fn glassTurned(rotation: vec4f, v: vec3f) -> vec3f {
    return v + 2.0 * cross(rotation.xyz, cross(rotation.xyz, v) + rotation.w * v);
}

fn glassRibbonColor(ribbon: f32) -> vec3f {
    if (ribbon < 0.5) {
        return vec3f(1.0, 0.24, 0.05);
    }
    if (ribbon < 1.5) {
        return vec3f(0.03, 0.4, 0.98);
    }
    return vec3f(1.0, 0.7, 0.04);
}

fn glassInterior(point: vec3f) -> vec4f {
    let radius = length(point.xz);
    let turn = atan2(point.z, point.x) / GLASS_TURN + point.y * GLASS_TWIST / GLASS_TURN + 1.0;
    let sector = turn * GLASS_RIBBONS;
    let fromRibbon = abs(fract(sector) - 0.5) / GLASS_RIBBONS;
    let width = GLASS_RIBBON_HALF_TURN * (0.75 + 0.5 * radius);
    let body = 1.0 - smoothstep(GLASS_CORE_RADIUS - 0.2, GLASS_CORE_RADIUS + 0.04, length(point));
    let sheet = (1.0 - smoothstep(width * 0.2, width * 1.25, fromRibbon)) * smoothstep(0.03, 0.16, radius) * body;
    let veil = (1.0 - smoothstep(0.05, 0.6, length(point))) * 0.1;
    let ribbon = floor(sector) - GLASS_RIBBONS * floor(floor(sector) / GLASS_RIBBONS);
    let color = mix(vec3f(0.97, 0.98, 1.0), glassRibbonColor(ribbon), saturate(sheet * 1.4));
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
    let lightColor = light.color * mix(0.45, 1.0, input.shadow);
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
        let depthLight = 0.62 + 0.38 * saturate(dot(normalize(point + vec3f(1e-4)), light.toLight) * 0.5 + 0.5);
        color += clear * opacity * sample.rgb * depthLight;
        clear *= 1.0 - opacity;
    }
    let exitNormal = normalize(normal + inward * path);
    let focus = pow(saturate(dot(exitNormal, -normalize(light.toLight + vec3f(0.55, 0.75, 0.0)))), 14.0);
    let brightness = ambientLight() + lightColor * 0.72;
    color *= brightness;
    color += clear * (ground * (ambientLight() * 0.9 + lightColor * 0.42) + vec3f(0.05, 0.075, 0.1));
    color += lightColor * focus * vec3f(1.0, 0.93, 0.8) * 0.5 * clear;
    let facing = saturate(dot(normal, toCamera));
    let fresnel = GLASS_BASE_REFLECTANCE + (1.0 - GLASS_BASE_REFLECTANCE) * pow(1.0 - facing, 5.0);
    let mirrored = reflect(-toCamera, normal);
    let skyward = saturate(-mirrored.z * 0.5 + 0.5);
    let surroundings = mix(ground * 0.5, ambientLight() * 1.9 + vec3f(0.1), smoothstep(0.35, 0.95, skyward));
    color = mix(color, surroundings, fresnel);
    color *= mix(1.0, 0.5, smoothstep(0.5, 0.97, 1.0 - facing));
    color += lightColor * glassWindow(mirrored, normalize(light.toLight + GLASS_WINDOW_PLACE)) * 0.95;
    color += lightColor * pow(saturate(dot(mirrored, normalize(light.toLight + vec3f(-0.9, 0.5, 0.0)))), 60.0) * 0.18;
    return vec4f(color * input.tint.rgb, 1.0);
}

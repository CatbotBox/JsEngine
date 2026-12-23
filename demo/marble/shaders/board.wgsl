const BOARD_LUMA: vec3f = vec3f(0.3, 0.59, 0.11);
const BOARD_RELIEF: f32 = 0.022;
const BOARD_CONTACT_DARKNESS: f32 = 0.82;
const BOARD_CAUSTIC_RADIUS: f32 = 0.42;
const BOARD_CAUSTIC_STRENGTH: f32 = 0.85;
const BOARD_CAUSTIC_START: vec2f = vec2f(0.4, 1.1);
const BOARD_CAUSTIC_END: vec2f = vec2f(1.6, 4.0);
const BOARD_NEAREST_SQUARED: f32 = 1e-4;
const BOARD_DIRECT_CONTACT: f32 = 0.5;
const BOARD_FRESNEL_BASE: f32 = 0.35;
const BOARD_FRESNEL_RISE: f32 = 0.65;
const BOARD_FRESNEL_POWER: f32 = 3.0;
const BOARD_WINDOW_SHARPNESS: f32 = 26.0;
const BOARD_WINDOW_SPREAD: f32 = 0.25;
const BOARD_WINDOW_STRENGTH: f32 = 0.42;
const BOARD_SKY_STRENGTH: f32 = 0.1;
const BOARD_HIGHLIGHT_STRENGTH: f32 = 0.6;
const BOARD_SHADOWED_SHEEN: f32 = 0.4;
const BOARD_LIGHT_MAP_FLOOR: f32 = 0.36;
const BOARD_SHARPEST_TEXEL: f32 = 1e-3;

fn boardSharpTexel(uv: vec2f) -> vec3f {
    let size = vec2f(textureDimensions(materialTexture));
    let texels = uv * size - 0.5;
    let blend = clamp(fwidth(texels), vec2f(BOARD_SHARPEST_TEXEL), vec2f(1.0));
    let sharpened = floor(texels) + saturate((fract(texels) - 0.5) / blend + 0.5);
    return textureSampleGrad(materialTexture, materialSampler, (sharpened + 0.5) / size, dpdx(uv), dpdy(uv)).rgb;
}

fn boardPanelUv(uv: vec2f) -> vec2f {
    let margin = 0.5 / vec2f(textureDimensions(materialTexture));
    return clamp(uv, margin, 1.0 - margin);
}

fn boardReliefNormal(viewPosition: vec3f, normal: vec3f, height: f32) -> vec3f {
    let alongX = dpdx(viewPosition);
    let alongY = dpdy(viewPosition);
    let crossY = cross(alongY, normal);
    let crossX = cross(normal, alongX);
    let area = dot(alongX, crossY);
    let slope = sign(area) * (dpdx(height) * crossY + dpdy(height) * crossX);
    let bent = abs(area) * normal - BOARD_RELIEF * slope;
    return normalize(select(bent, normal, dot(bent, bent) <= 0.0));
}

fn boardContact(input: SurfaceInput, marble: vec3f, radius: f32) -> f32 {
    let toMarble = marble - input.viewPosition;
    let distanceSquared = max(dot(toMarble, toMarble), BOARD_NEAREST_SQUARED);
    let facing = saturate(dot(input.viewNormal, toMarble / sqrt(distanceSquared)));
    return 1.0 - BOARD_CONTACT_DARKNESS * saturate(facing * radius * radius / distanceSquared);
}

fn boardCaustic(input: SurfaceInput, marble: vec3f, radius: f32, toLight: vec3f) -> f32 {
    let behind = input.viewPosition - marble;
    let along = dot(behind, -toLight);
    let across = length(behind + toLight * along) / (radius * BOARD_CAUSTIC_RADIUS);
    let started = smoothstep(BOARD_CAUSTIC_START.x * radius, BOARD_CAUSTIC_START.y * radius, along);
    let ended = smoothstep(BOARD_CAUSTIC_END.x * radius, BOARD_CAUSTIC_END.y * radius, along);
    return exp(-across * across) * started * (1.0 - ended);
}

fn surface(input: SurfaceInput) -> vec4f {
    let marble = vec3f(input.params[0], input.params[1], input.params[2]);
    let radius = input.params[3];
    let detailScale = input.params[4];
    let mapped = detailScale > 0.0;
    let backdrop = input.params[5] > 0.0;
    var texel = input.texel.rgb;
    let detail = boardSharpTexel(select(input.uv * max(detailScale, 1.0), boardPanelUv(input.uv), backdrop));
    var openness = 1.0;
    var gloss = input.gloss;
    if (mapped) {
        texel = detail;
        openness = mix(BOARD_LIGHT_MAP_FLOOR, 1.0, input.gloss.r);
        gloss = vec3f(1.0);
    }
    let height = dot(texel, BOARD_LUMA);
    let relief = boardReliefNormal(input.viewPosition, input.viewNormal, height);
    if (backdrop) {
        return vec4f(detail * input.diffuseColor * input.tint.rgb, 1.0);
    }
    var bent = input;
    bent.viewNormal = select(relief, input.viewNormal, mapped);
    let light = sceneLight(0u, input.viewPosition);
    let contact = boardContact(input, marble, radius);
    let caustic = boardCaustic(input, marble, radius, light.toLight) * saturate(dot(input.viewNormal, light.toLight));
    let albedo = input.diffuseColor * input.tint.rgb * texel;
    let ambient = ambientLight() * openness * contact;
    let direct = max(lightDiffuse(bent) - ambientLight(), vec3f(0.0)) * mix(1.0, contact, BOARD_DIRECT_CONTACT);
    var rgb = albedo * (ambient + direct + light.color * caustic * BOARD_CAUSTIC_STRENGTH);
    rgb += input.emissiveColor * input.tint.rgb;
    let shine = input.specularColor * gloss * height;
    let mirrored = reflect(-input.toCamera, bent.viewNormal);
    let grazing = 1.0 - saturate(dot(bent.viewNormal, input.toCamera));
    let fresnel = BOARD_FRESNEL_BASE + BOARD_FRESNEL_RISE * pow(grazing, BOARD_FRESNEL_POWER);
    let window = exp((dot(mirrored, light.toLight) - 1.0) * BOARD_WINDOW_SHARPNESS * BOARD_WINDOW_SPREAD);
    let sheen = window * BOARD_WINDOW_STRENGTH + saturate(-mirrored.z) * BOARD_SKY_STRENGTH;
    let reflected = light.color * sheen * fresnel * mix(BOARD_SHADOWED_SHEEN, 1.0, input.shadow);
    rgb += (lightSpecular(bent) * BOARD_HIGHLIGHT_STRENGTH + reflected) * shine * contact;
    return vec4f(rgb, 1.0);
}

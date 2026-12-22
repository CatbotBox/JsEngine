const BOARD_LUMA: vec3f = vec3f(0.3, 0.59, 0.11);
const BOARD_RELIEF: f32 = 0.022;
const BOARD_CONTACT_DARKNESS: f32 = 0.82;
const BOARD_CAUSTIC_RADIUS: f32 = 0.42;
const BOARD_CAUSTIC_STRENGTH: f32 = 0.85;
const BOARD_WINDOW_SHARPNESS: f32 = 26.0;
const BOARD_LIGHT_MAP_FLOOR: f32 = 0.36;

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
    let distanceSquared = max(dot(toMarble, toMarble), 1e-4);
    let facing = saturate(dot(input.viewNormal, toMarble / sqrt(distanceSquared)));
    return 1.0 - BOARD_CONTACT_DARKNESS * saturate(facing * radius * radius / distanceSquared);
}

fn boardCaustic(input: SurfaceInput, marble: vec3f, radius: f32, toLight: vec3f) -> f32 {
    let behind = input.viewPosition - marble;
    let along = dot(behind, -toLight);
    let across = length(behind + toLight * along) / (radius * BOARD_CAUSTIC_RADIUS);
    return exp(-across * across) * smoothstep(0.4 * radius, 1.1 * radius, along) * (1.0 - smoothstep(1.6 * radius, 4.0 * radius, along));
}

fn surface(input: SurfaceInput) -> vec4f {
    let marble = vec3f(input.params[0], input.params[1], input.params[2]);
    let radius = input.params[3];
    let detailScale = input.params[4];
    let mapped = detailScale > 0.0;
    var texel = input.texel.rgb;
    let detail = textureSample(materialTexture, materialSampler, input.uv * max(detailScale, 1.0)).rgb;
    var openness = 1.0;
    var gloss = input.gloss;
    if (mapped) {
        texel = detail;
        openness = mix(BOARD_LIGHT_MAP_FLOOR, 1.0, input.gloss.r);
        gloss = vec3f(1.0);
    }
    let height = dot(texel, BOARD_LUMA);
    var bent = input;
    bent.viewNormal = boardReliefNormal(input.viewPosition, input.viewNormal, height);
    let light = sceneLight(0u, input.viewPosition);
    let contact = boardContact(input, marble, radius);
    let caustic = boardCaustic(input, marble, radius, light.toLight) * saturate(dot(input.viewNormal, light.toLight));
    let albedo = input.diffuseColor * input.tint.rgb * texel;
    let ambient = ambientLight() * openness * contact;
    let direct = max(lightDiffuse(bent) - ambientLight(), vec3f(0.0)) * mix(1.0, contact, 0.5);
    var rgb = albedo * (ambient + direct + light.color * caustic * BOARD_CAUSTIC_STRENGTH);
    rgb += input.emissiveColor * input.tint.rgb;
    let shine = input.specularColor * gloss * height;
    let mirrored = reflect(-input.toCamera, bent.viewNormal);
    let fresnel = 0.35 + 0.65 * pow(1.0 - saturate(dot(bent.viewNormal, input.toCamera)), 3.0);
    let sheen = exp((dot(mirrored, light.toLight) - 1.0) * BOARD_WINDOW_SHARPNESS * 0.25) * 0.42 + saturate(-mirrored.z) * 0.1;
    rgb += (lightSpecular(bent) * 0.6 + light.color * sheen * fresnel * mix(0.4, 1.0, input.shadow)) * shine * contact;
    return vec4f(rgb, 1.0);
}

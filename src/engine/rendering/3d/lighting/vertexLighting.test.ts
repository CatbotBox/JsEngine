import {describe, expect, test} from "../../../testing/harness";
import {Vec, Vec4} from "../../../math/types/vec";
import {LocalToWorld} from "../../../translation/localToWorld";
import {Mesh} from "../mesh";
import {MeshBuilder} from "../meshBuilder";
import {Material} from "../material";
import {Texture} from "../texture";
import {ViewSpaceMesh} from "../viewSpaceMesh";
import {SceneLights} from "./sceneLights";
import {VertexLighting, VertexShading} from "./vertexLighting";
import {Color} from "../../color";

function triangleFacingPlusZ(): Mesh {
    const builder = new MeshBuilder();
    builder.vertices.push(Vec.alloc3(0, 0, 0), Vec.alloc3(1, 0, 0), Vec.alloc3(0, 1, 0));
    builder.triangles.push(Vec.alloc3(0, 1, 2));
    builder.generateUvs();
    builder.generateNormals();
    return new Mesh(builder);
}

const identity = LocalToWorld.identity();
const identityMatrix = Vec.toArray(identity);
const identityNormalMatrix = LocalToWorld.normalMatrix3(identity, new Float32Array(9));

function roundedFirstVertex(rgb: Float64Array): number[] {
    return Array.from(rgb.subarray(0, 3)).map(v => Math.round(v * 1000) / 1000);
}

function firstVertexTotal(shading: VertexShading): number[] {
    return roundedFirstVertex(shading.diffuseRgb.map((diffuse, i) => diffuse + shading.specularRgb[i]));
}

function shadeTriangle(setup: (lights: SceneLights) => void, albedo = Color.hex("#ffffff")): number[] {
    const lights = new SceneLights();
    lights.beginGather();
    setup(lights);
    const lighting = new VertexLighting();
    lighting.beginFrame(lights, identity);
    const viewMesh = new ViewSpaceMesh().transformFrom(triangleFacingPlusZ(), new Float32Array(identityMatrix), identityNormalMatrix);
    return firstVertexTotal(lighting.shade(viewMesh, albedo));
}

describe("ViewSpaceMesh", () => {
    test("transforms positions with the full affine matrix and normals with the normal matrix", () => {
        const m = LocalToWorld.fromTRS(LocalToWorld.identity(), Vec.alloc3(10, 0, 0), Vec4.alloc(0, 0, 0, 1), Vec.alloc3(2, 1, 1));
        const normalMatrix = LocalToWorld.normalMatrix3(m, new Float32Array(9));
        const viewMesh = new ViewSpaceMesh().transformFrom(triangleFacingPlusZ(), new Float32Array(Vec.toArray(m)), normalMatrix);
        expect(viewMesh.vertCount).toBe(3);
        expect(viewMesh.hasNormals).toBe(true);
        expect(Array.from(viewMesh.positions.subarray(3, 6))).toEqual([12, 0, 0]);
        expect(Array.from(viewMesh.normals.subarray(0, 3))).toEqual([0, 0, 1]);
    });
});

describe("VertexLighting", () => {
    test("reports unlit when the scene has no lights", () => {
        const lights = new SceneLights();
        lights.beginGather();
        const lighting = new VertexLighting();
        lighting.beginFrame(lights, identity);
        expect(lighting.lit).toBe(false);
    });

    const shades: readonly (readonly [string, (lights: SceneLights) => void, Color, readonly number[]])[] = [
        ["ambient alone multiplies the albedo", l => l.addAmbient(0.2, 0.4, 0.6), Color.hex("#80ff00"), [0.1, 0.4, 0]],
        ["a directional light onto the surface adds its full colour", l => {
            l.addAmbient(0.1, 0.1, 0.1);
            l.addDirectional(0, 0, -1, 0.5, 0.5, 0.5);
        }, Color.WHITE, [0.6, 0.6, 0.6]],
        ["a directional light from behind adds nothing", l => l.addDirectional(0, 0, 1, 1, 1, 1), Color.WHITE, [0, 0, 0]],
        ["a grazing directional light scales by the cosine", l => l.addDirectional(Math.SQRT1_2, 0, -Math.SQRT1_2, 1, 1, 1), Color.WHITE, [0.707, 0.707, 0.707]],
        ["intensity is not clamped here, so the rasterizer decides saturation", l => l.addDirectional(0, 0, -1, 3, 3, 3), Color.WHITE, [3, 3, 3]],
        ["a point light falls off with distance", l => l.addPoint(0, 0, 1, 1, 1, 1, 2), Color.WHITE, [0.563, 0.563, 0.563]],
        ["a point light reaches zero at its range", l => l.addPoint(0, 0, 2, 1, 1, 1, 2), Color.WHITE, [0, 0, 0]],
        ["a point light behind the surface adds nothing", l => l.addPoint(0, 0, -1, 1, 1, 1, 5), Color.WHITE, [0, 0, 0]],
    ];
    for (const [name, setup, albedo, rgb] of shades) test(name, () => expect(shadeTriangle(setup, albedo)).toEqual([...rgb]));

    test("light positions and directions are transformed into view space", () => {
        const viewMatrix = LocalToWorld.fromTRS(LocalToWorld.identity(), Vec.alloc3(0, 0, -1), Vec4.alloc(0, 0, 0, 1), Vec.alloc3(1, 1, 1));
        const lights = new SceneLights();
        lights.beginGather();
        lights.addPoint(0, 0, 2, 1, 1, 1, 2);
        const lighting = new VertexLighting();
        lighting.beginFrame(lights, viewMatrix);
        const viewMesh = new ViewSpaceMesh().transformFrom(triangleFacingPlusZ(), new Float32Array(identityMatrix), identityNormalMatrix);
        const rgb = lighting.shade(viewMesh, Color.hex("#ffffff")).diffuseRgb;
        expect(Math.round(rgb[0] * 1000) / 1000).toBe(0.563);
    });
});

function triangleFacingCamera(material: Material, firstVertexUv: [number, number] = [0, 0]): Mesh {
    const builder = new MeshBuilder();
    builder.vertices.push(Vec.alloc3(0, 0, 5), Vec.alloc3(0, 1, 5), Vec.alloc3(1, 0, 5));
    builder.triangles.push(Vec.alloc3(0, 1, 2));
    builder.materials.push(material);
    builder.vertexMaterial.push(0, 0, 0);
    builder.uvs.push(Vec.alloc2(firstVertexUv[0], firstVertexUv[1]), Vec.alloc2(0, 1), Vec.alloc2(1, 0));
    builder.generateNormals();
    return new Mesh(builder);
}

function glossyMaterial(diffuse: Color, specular: Color, shininess: number, emissive: Color = Color.BLACK): Material {
    const material = new Material("glossy", diffuse);
    material.specularColor = specular;
    material.shininess = shininess;
    material.emissiveColor = emissive;
    return material;
}

function shadeFacingCamera(setup: (lights: SceneLights) => void, material: Material, tint = Color.hex("#ffffff"), firstVertexUv?: [number, number]): VertexShading {
    const lights = new SceneLights();
    lights.beginGather();
    setup(lights);
    const lighting = new VertexLighting();
    lighting.beginFrame(lights, identity);
    const viewMesh = new ViewSpaceMesh().transformFrom(triangleFacingCamera(material, firstVertexUv), new Float32Array(identityMatrix), identityNormalMatrix);
    return lighting.shade(viewMesh, tint);
}

function shadeVertexFacingCamera(setup: (lights: SceneLights) => void, material: Material, tint = Color.hex("#ffffff"), firstVertexUv?: [number, number]): number[] {
    return firstVertexTotal(shadeFacingCamera(setup, material, tint, firstVertexUv));
}

const HALF_GREY_RGB = Color.hex("#808080");
const halfSpecular = 128 / 255;
const towardsFace = (lights: SceneLights) => lights.addDirectional(0, 0, 1, 1, 1, 1);
const fortyFiveDegreesOntoFace = (lights: SceneLights) => lights.addDirectional(-1, 0, 1, 1, 1, 1);

describe("VertexLighting specular and emissive", () => {
    test("the mirror direction gives the full specular color at any shininess", () => {
        for (const shininess of [1, 8, 96, 1000]) {
            const rgb = shadeVertexFacingCamera(towardsFace, glossyMaterial(Color.BLACK, HALF_GREY_RGB, shininess));
            expect(rgb).toEqual([0.502, 0.502, 0.502]);
        }
    });

    test("off the mirror direction the highlight follows cos(angle)^shininess", () => {
        const normalDotHalf = Math.cos(Math.PI / 8);
        for (const shininess of [2, 8]) {
            const expected = Math.round(halfSpecular * Math.pow(normalDotHalf, shininess) * 1000) / 1000;
            const rgb = shadeVertexFacingCamera(fortyFiveDegreesOntoFace, glossyMaterial(Color.BLACK, HALF_GREY_RGB, shininess));
            expect(rgb[0]).toBeCloseTo(expected, 3);
            expect(rgb[1]).toBe(rgb[0]);
            expect(rgb[2]).toBe(rgb[0]);
        }
    });

    test("a negligible highlight, or light from behind the face, gives nothing", () => {
        expect(shadeVertexFacingCamera(fortyFiveDegreesOntoFace, glossyMaterial(Color.BLACK, HALF_GREY_RGB, 1000))).toEqual([0, 0, 0]);
        expect(shadeVertexFacingCamera(l => l.addDirectional(0, 0, -1, 1, 1, 1), glossyMaterial(Color.BLACK, HALF_GREY_RGB, 8))).toEqual([0, 0, 0]);
    });

    test("point light highlights attenuate with the same falloff as their diffuse term", () => {
        const pointLight = (l: SceneLights) => l.addPoint(0, 0, 4, 1, 1, 1, 2);
        expect(shadeVertexFacingCamera(pointLight, glossyMaterial(Color.WHITE, Color.BLACK, 8))).toEqual([0.563, 0.563, 0.563]);
        expect(shadeVertexFacingCamera(pointLight, glossyMaterial(Color.BLACK, Color.WHITE, 8))).toEqual([0.563, 0.563, 0.563]);
        expect(shadeVertexFacingCamera(pointLight, glossyMaterial(Color.WHITE, Color.WHITE, 8))).toEqual([1.125, 1.125, 1.125]);
    });

    test("the highlight is kept apart from the diffuse and emissive light, and shading reports whether any material can make one", () => {
        const shading = shadeFacingCamera(towardsFace, glossyMaterial(HALF_GREY_RGB, Color.WHITE, 8, Color.hex("#404040")));
        expect(roundedFirstVertex(shading.diffuseRgb)).toEqual([0.753, 0.753, 0.753]);
        expect(roundedFirstVertex(shading.specularRgb)).toEqual([1, 1, 1]);
        expect([shading.hasSpecular, shadeFacingCamera(towardsFace, glossyMaterial(HALF_GREY_RGB, Color.BLACK, 8)).hasSpecular]).toEqual([true, false]);
    });

    test("specular color is tinted like the albedo", () => {
        expect(shadeVertexFacingCamera(towardsFace, glossyMaterial(Color.BLACK, Color.WHITE, 8), Color.hex("#0080ff"))).toEqual([0, 0.502, 1]);
    });

    test("emissive adds the material color even with no lights and is tinted", () => {
        const emissive = glossyMaterial(Color.WHITE, Color.BLACK, 0, Color.hex("#404040"));
        expect(shadeVertexFacingCamera(() => {}, emissive)).toEqual([0.251, 0.251, 0.251]);
        expect(shadeVertexFacingCamera(() => {}, emissive, HALF_GREY_RGB)).toEqual([0.126, 0.126, 0.126]);
        expect(shadeVertexFacingCamera(l => l.addAmbient(0.5, 0.5, 0.5), emissive)).toEqual([0.751, 0.751, 0.751]);
    });

    test("a specular texture scales the highlight by the texel at the vertex uv", () => {
        const glossMap = Texture.fromRgba(2, 1, new Uint8Array([0, 0, 0, 255, 255, 128, 0, 255]));
        const material = glossyMaterial(Color.BLACK, Color.WHITE, 8);
        material.specularTexture = glossMap;
        expect(shadeVertexFacingCamera(towardsFace, material, Color.WHITE, [0.25, 0.5])).toEqual([0, 0, 0]);
        expect(shadeVertexFacingCamera(towardsFace, material, Color.WHITE, [0.75, 0.5])).toEqual([1, 0.502, 0]);
        expect(shadeVertexFacingCamera(towardsFace, material, Color.WHITE, [1.75, -0.5])).toEqual([1, 0.502, 0]);
    });
});

const RANGE = 4;
const POINT_ABOVE = 0.563;
const POINT_ABOVE_EXACT = (1 - 4 / (RANGE * RANGE)) ** 2;
const INNER_CONE = 0.2;
const OUTER_CONE = 0.4;
const CONE_EDGE_MARGIN = 0.01;
const GLOSSY_SHININESS = 64;
const SHARP_SHININESS = 512;
const SPHERE_RADIUS = 0.6;
const TINY_SIZE = 1e-6;
const HALF_POWER = 0.5;

function spotAboveTiltedBy(angle: number, cosInner = Math.cos(INNER_CONE), cosOuter = Math.cos(OUTER_CONE)): (lights: SceneLights) => void {
    return lights => lights.addSpot(0, 0, 2, 0, Math.sin(angle), -Math.cos(angle), 1, 1, 1, RANGE, cosInner, cosOuter);
}

function alphaOf(shininess: number): number {
    return Math.sqrt(2 / (shininess + 2));
}

describe("VertexLighting spot lights", () => {
    test("inside the inner cone a spot light shades exactly like a point light at its position", () => {
        expect(shadeTriangle(spotAboveTiltedBy(0))).toEqual([POINT_ABOVE, POINT_ABOVE, POINT_ABOVE]);
        expect(shadeTriangle(spotAboveTiltedBy(INNER_CONE - CONE_EDGE_MARGIN))).toEqual([POINT_ABOVE, POINT_ABOVE, POINT_ABOVE]);
    });

    test("past the outer cone it gives nothing, and halfway between the cone cosines it gives half, smoothly", () => {
        expect(shadeTriangle(spotAboveTiltedBy(OUTER_CONE + CONE_EDGE_MARGIN))).toEqual([0, 0, 0]);
        const halfwayCos = (Math.cos(INNER_CONE) + Math.cos(OUTER_CONE)) * HALF_POWER;
        expect(shadeTriangle(spotAboveTiltedBy(Math.acos(halfwayCos)))[0]).toBeCloseTo(POINT_ABOVE_EXACT * HALF_POWER, 3);
        const justInsideOuter = shadeTriangle(spotAboveTiltedBy(OUTER_CONE - CONE_EDGE_MARGIN))[0];
        expect(justInsideOuter).toBeGreaterThan(0);
        expect(justInsideOuter).toBeLessThan(0.01);
    });

    test("equal cone cosines make a hard edge instead of dividing by zero", () => {
        const hard = Math.cos(OUTER_CONE);
        expect(shadeTriangle(spotAboveTiltedBy(OUTER_CONE - CONE_EDGE_MARGIN, hard, hard))).toEqual([POINT_ABOVE, POINT_ABOVE, POINT_ABOVE]);
        expect(shadeTriangle(spotAboveTiltedBy(OUTER_CONE + CONE_EDGE_MARGIN, hard, hard))).toEqual([0, 0, 0]);
    });

    test("distance falls off like a point light and reaches zero at the range", () => {
        expect(shadeTriangle(l => l.addSpot(0, 0, RANGE, 0, 0, -1, 1, 1, 1, RANGE, Math.cos(INNER_CONE), Math.cos(OUTER_CONE)))).toEqual([0, 0, 0]);
        expect(shadeTriangle(l => l.addSpot(0, 0, 1, 0, 0, -1, 1, 1, 1, 2, Math.cos(INNER_CONE), Math.cos(OUTER_CONE))))
            .toEqual(shadeTriangle(l => l.addPoint(0, 0, 1, 1, 1, 1, 2)));
    });
});

describe("VertexLighting sphere and tube lights", () => {
    test("shrunk to nothing, a sphere or tube light shades like a point light, highlight included", () => {
        const point = (l: SceneLights) => l.addPoint(0.3, 0.2, 1, 1, 0.9, 0.8, RANGE);
        const glossy = glossyMaterial(HALF_GREY_RGB, Color.WHITE, GLOSSY_SHININESS);
        for (const size of [0, TINY_SIZE]) {
            const sphere = (l: SceneLights) => l.addSphere(0.3, 0.2, 1, 1, 0.9, 0.8, RANGE, size);
            const tube = (l: SceneLights) => l.addTube(0.3, 0.2, 1, 1, 0, 0, 1, 0.9, 0.8, RANGE, size, size);
            expect(shadeTriangle(sphere)).toEqual(shadeTriangle(point));
            expect(shadeTriangle(tube)).toEqual(shadeTriangle(point));
            expect(shadeVertexFacingCamera(sphere, glossy)).toEqual(shadeVertexFacingCamera(point, glossy));
            expect(shadeVertexFacingCamera(tube, glossy)).toEqual(shadeVertexFacingCamera(point, glossy));
        }
    });

    test("range is measured from the sphere's surface, so a bigger bulb reaches further", () => {
        const surfaceAt = (radius: number) => shadeTriangle(l => l.addSphere(0, 0, 2, 1, 1, 1, RANGE, radius))[0];
        expect(surfaceAt(0)).toBe(POINT_ABOVE);
        expect(surfaceAt(1)).toBeCloseTo((1 - 1 / (RANGE * RANGE)) ** 2, 3);
        expect(shadeTriangle(l => l.addSphere(0, 0, RANGE + 0.5, 1, 1, 1, RANGE, 0))).toEqual([0, 0, 0]);
        expect(shadeTriangle(l => l.addSphere(0, 0, RANGE + 0.5, 1, 1, 1, RANGE, 1))[0]).toBeGreaterThan(0);
    });

    test("seen in a mirror direction, a sphere light's peak is scaled by Karis's energy normalisation (alpha / alpha')^2", () => {
        const radius = SPHERE_RADIUS;
        const centreDistance = 4;
        const shading = shadeFacingCamera(l => l.addSphere(0, 0, 1, 1, 1, 1, 10, radius), glossyMaterial(Color.BLACK, Color.WHITE, GLOSSY_SHININESS));
        const alpha = alphaOf(GLOSSY_SHININESS);
        const widened = alpha + radius / (3 * centreDistance);
        const surfaceDistance = centreDistance - radius;
        const attenuation = (1 - surfaceDistance * surfaceDistance / 100) ** 2;
        expect(shading.specularRgb[0]).toBeCloseTo(attenuation * (alpha / widened) ** 2, 5);
    });

    test("the highlight of a sphere, or of a tube along its length, reaches angles where a point light's is negligible", () => {
        const sharp = glossyMaterial(Color.BLACK, Color.WHITE, SHARP_SHININESS);
        const highlight = (setup: (lights: SceneLights) => void) => shadeVertexFacingCamera(setup, sharp)[0];
        expect(highlight(l => l.addPoint(1.2, 0, 1, 1, 1, 1, 10))).toBe(0);
        expect(highlight(l => l.addSphere(1.2, 0, 1, 1, 1, 1, 10, 1))).toBeGreaterThan(0.1);
        expect(highlight(l => l.addTube(1.2, 0, 1, 1, 0, 0, 1, 1, 1, 10, 1.5, 0))).toBeGreaterThan(0.1);
    });

    test("a tube lights a surface from the nearest point of its segment, whose length lies along the given axis", () => {
        expect(shadeTriangle(l => l.addTube(3, 0, 1, 2, 0, 0, 1, 1, 1, RANGE, 3, 0)))
            .toEqual(shadeTriangle(l => l.addPoint(0, 0, 1, 1, 1, 1, RANGE)));
        expect(shadeTriangle(l => l.addTube(3, 0, 1, 0, 2, 0, 1, 1, 1, RANGE, 3, 0)))
            .toEqual(shadeTriangle(l => l.addPoint(3, 0, 1, 1, 1, 1, RANGE)));
    });
});

describe("VertexLighting rect lights", () => {
    const facingDown = (l: SceneLights, halfWidth: number, halfHeight: number) =>
        l.addRect(0, 0, 2, 0, 0, -1, 1, 0, 0, 0, -1, 0, 1, 1, 1, RANGE, halfWidth, halfHeight);

    test("shrunk to nothing and seen straight on, a rect light shades like a point light, highlight included", () => {
        expect(shadeTriangle(l => facingDown(l, 0, 0))).toEqual([POINT_ABOVE, POINT_ABOVE, POINT_ABOVE]);
        expect(shadeTriangle(l => facingDown(l, TINY_SIZE, TINY_SIZE))).toEqual([POINT_ABOVE, POINT_ABOVE, POINT_ABOVE]);
        const glossy = glossyMaterial(HALF_GREY_RGB, Color.WHITE, GLOSSY_SHININESS);
        expect(shadeVertexFacingCamera(l => l.addRect(0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, 10, 0, 0), glossy))
            .toEqual(shadeVertexFacingCamera(l => l.addPoint(0, 0, 1, 1, 1, 1, 10), glossy));
    });

    test("it is one-sided: nothing behind its plane or in it", () => {
        expect(shadeTriangle(l => l.addRect(0, 0, 2, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, RANGE, 1, 1))).toEqual([0, 0, 0]);
        expect(shadeTriangle(l => l.addRect(0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 1, 1, 1, RANGE, 1, 1))).toEqual([0, 0, 0]);
    });

    test("a panel seen at an angle sends less light, by the cosine at the panel", () => {
        const sixtyDegrees = Math.PI / 3;
        const tilted = shadeTriangle(l => l.addRect(0, 0, 2, 0, Math.sin(sixtyDegrees), -Math.cos(sixtyDegrees), 1, 0, 0, 0, 0, 1, 1, 1, 1, RANGE, 0, 0));
        expect(tilted[0]).toBeCloseTo(POINT_ABOVE_EXACT * Math.cos(sixtyDegrees), 3);
    });

    test("the closest point of the rectangle stands in for the whole panel", () => {
        const offToTheSide = shadeTriangle(l => l.addRect(3, 0, 2, 0, 0, -1, 1, 0, 0, 0, 1, 0, 1, 1, 1, RANGE, 1, 1))[0];
        const towardEdge = Math.SQRT1_2;
        const falloff = 1 - 8 / (RANGE * RANGE);
        expect(offToTheSide).toBeCloseTo(towardEdge * falloff * falloff * towardEdge, 3);
        expect(shadeTriangle(l => facingDown(l, 5, 5))).toEqual([POINT_ABOVE, POINT_ABOVE, POINT_ABOVE]);
    });

    test("a panel's highlight is widened and normalised in both of its directions", () => {
        const sharp = glossyMaterial(Color.BLACK, Color.WHITE, SHARP_SHININESS);
        expect(shadeVertexFacingCamera(l => l.addRect(1.2, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, 10, 0, 0), sharp)).toEqual([0, 0, 0]);
        expect(shadeVertexFacingCamera(l => l.addRect(1.2, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, 10, 1.5, 0.5), sharp)[0]).toBeGreaterThan(0);
    });
});

describe("VertexLighting hemisphere light", () => {
    const sky = [0.6, 0.4, 0.2];
    const ground = [0.2, 0.2, 0];
    const hemisphereWithUp = (x: number, y: number, z: number) => (l: SceneLights) => l.addHemisphere(x, y, z, sky[0], sky[1], sky[2], ground[0], ground[1], ground[2]);

    test("a normal along the up axis sees the sky, against it the ground, and across it the average", () => {
        expect(shadeTriangle(hemisphereWithUp(0, 0, 1))).toEqual(sky);
        expect(shadeTriangle(hemisphereWithUp(0, 0, -1))).toEqual(ground);
        expect(shadeTriangle(hemisphereWithUp(1, 0, 0))).toEqual([0.4, 0.3, 0.1]);
        expect(shadeTriangle(hemisphereWithUp(0, 0, 3))).toEqual(sky);
    });

    test("it adds to the ambient light rather than replacing it, and on its own still counts as lit", () => {
        expect(shadeTriangle(l => {
            l.addAmbient(0.1, 0.1, 0.1);
            hemisphereWithUp(0, 0, 1)(l);
        })).toEqual([0.7, 0.5, 0.3]);
        const lights = new SceneLights();
        lights.beginGather();
        hemisphereWithUp(0, 1, 0)(lights);
        const lighting = new VertexLighting();
        lighting.beginFrame(lights, identity);
        expect(lighting.lit).toBe(true);
    });

    test("it makes no highlight", () => {
        const shading = shadeFacingCamera(hemisphereWithUp(0, 0, -1), glossyMaterial(Color.BLACK, Color.WHITE, GLOSSY_SHININESS));
        expect(roundedFirstVertex(shading.specularRgb)).toEqual([0, 0, 0]);
    });

    test("the up axis turns with the camera", () => {
        const viewMatrix = LocalToWorld.fromTRS(LocalToWorld.identity(), Vec.alloc3(0, 0, 0), Vec4.alloc(0, Math.SQRT1_2, 0, Math.SQRT1_2), Vec.alloc3(1, 1, 1));
        const lights = new SceneLights();
        lights.beginGather();
        hemisphereWithUp(-1, 0, 0)(lights);
        const lighting = new VertexLighting();
        lighting.beginFrame(lights, viewMatrix);
        const viewMesh = new ViewSpaceMesh().transformFrom(triangleFacingPlusZ(), new Float32Array(identityMatrix), identityNormalMatrix);
        expect(roundedFirstVertex(lighting.shade(viewMesh, Color.WHITE).diffuseRgb)).toEqual(sky);
    });
});

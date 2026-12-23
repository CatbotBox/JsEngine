import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core";
import type {Resource} from "../../engine/core";
import {engineRegistry} from "../../engine/testing/engineRegistry";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {savedAndLoaded} from "../../engine/testing/worldRoundTrip";
import type {ComponentSchemaRegistry} from "../../engine/scene/componentSchemaRegistry";
import {deserializeInto} from "../../engine/scene/sceneDeserialization";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import {MESH_PIXEL_PASS_SETTINGS_SCHEMA_ENTRY} from "../pixels/3d/schemas";
import {PIXELS_SCHEMAS, registerPixelsComponentSchemas} from "../pixels/pixelsComponentSchemas";
import {GPU_HOST_SCHEMAS, GPU_SCHEMAS, registerGpuComponentSchemas} from "./gpuComponentSchemas";
import {GpuMeshPassSettings, SINGLE_SAMPLE_COUNT} from "./gpuMeshPassSettings";
import {GpuPostProcessSettings} from "./gpuPostProcessSettings";
import {GpuShadowSettings} from "./gpuShadowSettings";
import {GpuSurfaceShader, LIT_SURFACE_SHADER} from "./gpuSurfaceShader";

function registry(): ComponentSchemaRegistry {
    const result = engineRegistry();
    registerPixelsComponentSchemas(result);
    registerGpuComponentSchemas(result);
    return result;
}

describe("gpu component schemas", () => {
    test("a gpu host registers the pixels types but the pixel mesh pass settings, then the gpu types", () => {
        expect(GPU_HOST_SCHEMAS).toEqual([...PIXELS_SCHEMAS.filter(entry => entry !== MESH_PIXEL_PASS_SETTINGS_SCHEMA_ENTRY), ...GPU_SCHEMAS]);
    });

    test("the mesh pass, shadow and post-process settings are saved under their field names and load back at non-default values", () => {
        const changed: readonly (readonly [new () => Resource, Record<string, unknown>])[] = [
            [GpuMeshPassSettings, {textureFiltering: "linear", sampleCount: SINGLE_SAMPLE_COUNT, orthographicDepthRange: 250, evictUnusedAfterFrames: 30, lodTrianglesPerPixel: 0.5, renderScale: 2}],
            [GpuShadowSettings, {
                mapSize: 1024, maxDistance: 35, fadeFraction: 0.2, depthBiasTexels: 0.25, normalBiasTexels: 2.5, slopeBias: 1.5, filterRadiusTexels: 2, strength: 0.75,
                maxShadowedLights: 4, maxPointShadows: 1, spotMapSize: 768, pointMapSize: 256,
            }],
            [GpuPostProcessSettings, {exposure: 1.25, toneMapping: "agx", bloomEnabled: false, bloomThreshold: 1.5, bloomKnee: 0.3, bloomIntensity: 0.12, bloomMipLevels: 4}],
        ];
        const {saved, loaded} = savedAndLoaded(registry(), world => {
            for (const [Settings, fields] of changed) world.resources.insert(Object.assign(new Settings(), fields));
        });
        const named = Object.fromEntries(changed.map(([Settings, fields]) => [Settings.name, fields]));
        expect([saved.entities, saved.resources]).toEqual([[], {...named, GpuMeshPassSettings: {...named.GpuMeshPassSettings, sampleCount: "single"}}]);
        for (const [Settings, fields] of changed) expect({...loaded.resources.get(Settings)}).toEqual({...new Settings(), ...fields});
    });

    test("GpuShadowSettings saved before the light budget and per-type map sizes existed loads them at their defaults", () => {
        const world = new World({platform: new MemoryPlatform()}), fields = {mapSize: 1024, strength: 0.75};
        deserializeInto(world, registry(), parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [], resources: {GpuShadowSettings: fields}}));
        expect({...world.resources.get(GpuShadowSettings)}).toEqual({...new GpuShadowSettings(), ...fields});
    });

    test("GpuSurfaceShader saves its name and its eight params, and loads them back", () => {
        const params = [0.25, 0.5, 1, 1.75, -2, 0, 8, 0.125];
        const {saved, loaded, entities} = savedAndLoaded(registry(), world => {
            world.entityManager.createEntity("hologram", [new GpuSurfaceShader("hologram", params)]);
            world.entityManager.createEntity("default", [new GpuSurfaceShader()]);
        });
        expect(saved.entities[0].components.GpuSurfaceShader).toEqual({name: "hologram", ...Object.fromEntries(params.map((value, index) => [`param${index}`, value]))});
        const shaders = entities.map(entity => loaded.entityManager.getComponent<GpuSurfaceShader>(entity, GpuSurfaceShader)!);
        expect(shaders.map(shader => [shader.name, Array.from(shader.params)])).toEqual([["hologram", params], [LIT_SURFACE_SHADER, params.map(() => 0)]]);
    });
});

import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {engineRegistry} from "../../testing/engineRegistry";
import {World} from "../../core";
import {serializeWorld} from "../../scene/sceneSerialization";
import {deserializeInto} from "../../scene/sceneDeserialization";
import {parseSceneDocument} from "../../scene/sceneDocument";
import {MeshRenderSettings} from "./meshRenderSettings";

const LOD_BIAS = 2;

describe("MeshRenderSettings", () => {
    test("is a Settings resource that defaults to textures and LOD on without bias, and round-trips explicit values", () => {
        const registry = engineRegistry();
        expect(registry.resourceByCtor(MeshRenderSettings)!.category).toBe("Settings");
        const settings = new MeshRenderSettings();
        expect([settings.textures, settings.lod, settings.lodBias]).toEqual([true, true, 0]);

        const source = new World({platform: new MemoryPlatform()});
        source.resources.insert(Object.assign(settings, {textures: false, lod: false, lodBias: LOD_BIAS}));
        const saved = serializeWorld(source, registry);
        expect(saved.document.resources?.MeshRenderSettings).toEqual({textures: false, lod: false, lodBias: LOD_BIAS});

        const target = new World({platform: new MemoryPlatform()});
        deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)));
        const loadedSettings = target.resources.get(MeshRenderSettings);
        expect([loadedSettings.textures, loadedSettings.lod, loadedSettings.lodBias]).toEqual([false, false, LOD_BIAS]);
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });
});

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
    test("defaults to textures and LOD on, no bias", () => {
        const settings = new MeshRenderSettings();
        expect([settings.textures, settings.lod, settings.lodBias]).toEqual([true, true, 0]);
    });

    test("the engine registers it as a Settings resource", () => {
        const schema = engineRegistry().resourceByCtor(MeshRenderSettings)!;
        expect(schema.category).toBe("Settings");
        expect(schema.fields).toEqual([
            {key: "textures", kind: "boolean"},
            {key: "lod", kind: "boolean"},
            {key: "lodBias", kind: "number"},
        ]);
    });

    test("round-trips explicit values", () => {
        const registry = engineRegistry();
        const settings = Object.assign(new MeshRenderSettings(), {textures: false, lod: false, lodBias: LOD_BIAS});
        const source = new World({platform: new MemoryPlatform()});
        source.resources.insert(settings);
        const saved = serializeWorld(source, registry);
        expect(saved.document.resources?.MeshRenderSettings).toEqual({
            textures: false, lod: false, lodBias: LOD_BIAS,
        });

        const target = new World({platform: new MemoryPlatform()});
        deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)));
        const loadedSettings = target.resources.get(MeshRenderSettings);
        expect([loadedSettings.textures, loadedSettings.lod, loadedSettings.lodBias]).toEqual([false, false, LOD_BIAS]);
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });
});

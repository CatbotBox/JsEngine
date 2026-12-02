import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {AssetPreloadPolicy} from "../scene/assetPreloadPolicy";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import {sceneAssetPaths} from "../scene/sceneAssetReferences";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import {serializeWorld} from "../scene/sceneSerialization";
import {deserializeInto} from "../scene/sceneDeserialization";
import {AudioClip} from "./audioClip";
import {AudioOneShot} from "./audioOneShot";
import {AudioSource} from "./audioSource";
import {AudioWhenNotLoaded} from "./audioWhenNotLoaded";

const CLIP_PATH = "sounds/beep.wav";
const CLIP_BYTES = new Uint8Array([82, 73, 70, 70]);

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

describe("audio component schemas", () => {
    test("preload and whenNotLoaded save by name, load back, and steer the clip's preload", () => {
        const platform = new MemoryPlatform({files: {[CLIP_PATH]: CLIP_BYTES}}), registry = engineRegistry();
        const world = new World({platform}), clip = new AudioClip(CLIP_PATH, CLIP_BYTES);
        world.entityManager.createEntity("speaker", [
            Object.assign(new AudioSource(), {clip, preload: AssetPreloadPolicy.Never, whenNotLoaded: AudioWhenNotLoaded.Skip}),
            Object.assign(new AudioOneShot(), {clip, preload: AssetPreloadPolicy.Always}),
        ]);
        const saved = serializeWorld(world, registry);
        const components = saved.document.entities[0].components;
        expect([components.AudioSource.preload, components.AudioSource.whenNotLoaded]).toEqual(["Never", "Skip"]);
        expect([components.AudioOneShot.preload, components.AudioOneShot.whenNotLoaded]).toEqual(["Always", "StartWhenReady"]);
        expect(sceneAssetPaths(saved.document, registry)).toEqual([{kind: "audioClip", path: CLIP_PATH, preload: true}]);

        const target = new World({platform});
        const loaded = deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)), {assets: platformSceneAssetLoader(platform)});
        const source = target.entityManager.getComponent<AudioSource>(loaded.entities[0], AudioSource)!;
        const oneShot = target.entityManager.getComponent<AudioOneShot>(loaded.entities[0], AudioOneShot)!;
        expect([source.preload, source.whenNotLoaded, oneShot.preload, oneShot.whenNotLoaded])
            .toEqual([AssetPreloadPolicy.Never, AudioWhenNotLoaded.Skip, AssetPreloadPolicy.Always, AudioWhenNotLoaded.StartWhenReady]);
        expect([source.clip?.sourcePath, [...source.clip!.readBytes()]]).toEqual([CLIP_PATH, [...CLIP_BYTES]]);
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });

    test("loading a clip whose file is missing throws naming its path", () => {
        const platform = new MemoryPlatform(), registry = engineRegistry();
        const document = parseSceneDocument(JSON.stringify({
            format: SCENE_DOCUMENT_FORMAT,
            version: SCENE_DOCUMENT_VERSION,
            entities: [{id: 1, name: "speaker", enabled: true, components: {AudioSource: {clip: {path: CLIP_PATH}}}}],
        }));
        expect(() => deserializeInto(new World({platform}), registry, document, {assets: platformSceneAssetLoader(platform)})).toThrow(CLIP_PATH);
    });
});

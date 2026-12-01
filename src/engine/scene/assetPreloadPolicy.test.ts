import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {AUDIO_CLIP_SIDECAR_FORMAT, AUDIO_CLIP_SIDECAR_SUFFIX, AUDIO_CLIP_SIDECAR_VERSION} from "../audio/audioClipSidecar";
import {Resource} from "../core";
import {AssetPreloadPolicy} from "./assetPreloadPolicy";
import {assetPreloadPolicySchemaMembers} from "./assetPreloadPolicySchema";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {resourceSchema, structFields} from "./componentSchemaBuilder";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {assetReferencePreloads, preloadAssetReferences} from "./assetPreload";
import {assetReferencesOfFields, LOAD_ON_DEMAND_FIELD_KEY, sceneAssetPaths} from "./sceneAssetReferences";
import type {SceneAssetReference} from "./sceneAssetReferences";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import type {SceneDocument, SceneFieldValues} from "./sceneDocument";

const AUDIO_CLIP_KIND = "audioClip";
const PREFAB_KIND = "prefab";
const NEVER_PATH = "sounds/never.wav";
const LAZY_PATH = "sounds/lazy.wav";
const EAGER_PATH = "sounds/eager.wav";
const PLAIN_PATH = "sounds/plain.wav";
const FORCED_PATH = "sounds/forced.wav";
const PREFAB_PATH = "prefabs/speaker.prefab.json";
const SIDECAR_SUFFIX = AUDIO_CLIP_SIDECAR_SUFFIX;

class ClipEntry {
    public clip: object | undefined = undefined;
    public preload = AssetPreloadPolicy.AssetDefault;
    public loadOnDemand = false;
}

class ClipCatalog extends Resource {
    public static readonly schema = resourceSchema(ClipCatalog, "ClipCatalog")
        .list("entries", {
            kind: "struct",
            typeName: "ClipEntry",
            create: () => new ClipEntry(),
            fields: structFields<ClipEntry>().asset("clip", AUDIO_CLIP_KIND, {preloadField: "preload"}).enum("preload", assetPreloadPolicySchemaMembers()).boolean("loadOnDemand").build(),
        })
        .build();

    public entries: ClipEntry[] = [];
}

function registry(): ComponentSchemaRegistry {
    const result = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(result);
    result.registerResourceClass(ClipCatalog);
    return result;
}

function sidecarText(preload: boolean): string {
    return JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, preload});
}

function speakerDocument(...sources: SceneFieldValues[]): SceneDocument {
    return {
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: sources.map((source, index) => ({id: index + 1, name: `speaker ${index}`, enabled: true, components: {AudioSource: source}})),
    };
}

function catalogReferences(...entries: SceneFieldValues[]): SceneAssetReference[] {
    return assetReferencesOfFields(registry().resourceByName("ClipCatalog")!.fields, {entries});
}

function entry(path: string, preload: string, loadOnDemand: boolean): SceneFieldValues {
    return {clip: {path}, preload, [LOAD_ON_DEMAND_FIELD_KEY]: loadOnDemand};
}

describe("per-reference preload", () => {
    test("a preload field's saved name decides the reference's preload", () => {
        const document = speakerDocument(
            {clip: {path: "a.wav"}, preload: "Always"},
            {clip: {path: "b.wav"}, preload: "Never"},
            {clip: {path: "c.wav"}, preload: "AssetDefault"},
            {clip: {path: "d.wav"}},
        );
        expect(sceneAssetPaths(document, registry())).toEqual([
            {kind: AUDIO_CLIP_KIND, path: "a.wav", preload: true},
            {kind: AUDIO_CLIP_KIND, path: "b.wav", preload: false},
            {kind: AUDIO_CLIP_KIND, path: "c.wav"},
            {kind: AUDIO_CLIP_KIND, path: "d.wav"},
        ]);
    });

    test("the schema members are the names the references read", () => {
        expect(assetPreloadPolicySchemaMembers()).toEqual({AssetDefault: AssetPreloadPolicy.AssetDefault, Always: AssetPreloadPolicy.Always, Never: AssetPreloadPolicy.Never});
    });

    test("references to one file merge Always over the asset's default over Never", () => {
        const merged = (...preloads: string[]) => sceneAssetPaths(speakerDocument(...preloads.map(preload => ({clip: {path: "a.wav"}, preload}))), registry());
        expect(merged("Never", "Never")).toEqual([{kind: AUDIO_CLIP_KIND, path: "a.wav", preload: false}]);
        expect(merged("Never", "AssetDefault")).toEqual([{kind: AUDIO_CLIP_KIND, path: "a.wav"}]);
        expect(merged("AssetDefault", "Never")).toEqual([{kind: AUDIO_CLIP_KIND, path: "a.wav"}]);
        expect(merged("Never", "Always", "AssetDefault")).toEqual([{kind: AUDIO_CLIP_KIND, path: "a.wav", preload: true}]);
    });

    test("preload and loadOnDemand merge independently", () => {
        expect(catalogReferences(entry("a.wav", "Never", true), entry("a.wav", "AssetDefault", false))).toEqual([{kind: AUDIO_CLIP_KIND, path: "a.wav"}]);
        expect(catalogReferences(entry("a.wav", "Always", true), entry("a.wav", "Never", true))).toEqual([{kind: AUDIO_CLIP_KIND, path: "a.wav", loadOnDemand: true, preload: true}]);
        expect(catalogReferences(entry("a.wav", "Never", false), entry("a.wav", "Never", true))).toEqual([{kind: AUDIO_CLIP_KIND, path: "a.wav", preload: false}]);
    });

    test("a reference's own preload wins over its asset type's default, which defaults to preloading", () => {
        const files = new MemoryPlatform({files: {[LAZY_PATH + SIDECAR_SUFFIX]: sidecarText(false)}}).files, types = registry();
        expect(assetReferencePreloads({kind: AUDIO_CLIP_KIND, path: LAZY_PATH}, types, files)).toBe(false);
        expect(assetReferencePreloads({kind: AUDIO_CLIP_KIND, path: LAZY_PATH, preload: true}, types, files)).toBe(true);
        expect(assetReferencePreloads({kind: AUDIO_CLIP_KIND, path: PLAIN_PATH}, types, files)).toBe(true);
        expect(assetReferencePreloads({kind: PREFAB_KIND, path: PREFAB_PATH}, types, files)).toBe(true);
    });
});

describe("preloadAssetReferences with preload choices", () => {
    test("fetches existing sidecars first, never a missing one, then only the references that preload", async () => {
        const platform = new MemoryPlatform({files: {
            [LAZY_PATH + SIDECAR_SUFFIX]: sidecarText(false),
            [EAGER_PATH + SIDECAR_SUFFIX]: sidecarText(true),
            [FORCED_PATH + SIDECAR_SUFFIX]: sidecarText(false),
        }});
        const batches: string[][] = [];
        await preloadAssetReferences([
            {kind: AUDIO_CLIP_KIND, path: NEVER_PATH, preload: false},
            {kind: AUDIO_CLIP_KIND, path: LAZY_PATH},
            {kind: AUDIO_CLIP_KIND, path: EAGER_PATH},
            {kind: AUDIO_CLIP_KIND, path: PLAIN_PATH},
            {kind: AUDIO_CLIP_KIND, path: FORCED_PATH, preload: true},
        ], registry(), platform.files, async paths => {
            batches.push([...paths]);
        });
        expect(batches).toEqual([[LAZY_PATH + SIDECAR_SUFFIX, EAGER_PATH + SIDECAR_SUFFIX], [EAGER_PATH, PLAIN_PATH, FORCED_PATH]]);
    });

    test("a reference that does not preload is not expanded, and a later reference that does still fetches the file", async () => {
        const prefab = JSON.stringify(speakerDocument({clip: {path: NEVER_PATH}, preload: "Always"}));
        const platform = new MemoryPlatform({files: {[PREFAB_PATH]: prefab}});
        const batches: string[][] = [];
        const fetch = async (paths: readonly string[]) => {
            batches.push([...paths]);
        };
        await preloadAssetReferences([{kind: PREFAB_KIND, path: PREFAB_PATH, preload: false}], registry(), platform.files, fetch);
        expect(batches).toEqual([]);
        await preloadAssetReferences([{kind: AUDIO_CLIP_KIND, path: NEVER_PATH, preload: false}, {kind: PREFAB_KIND, path: PREFAB_PATH}], registry(), platform.files, fetch);
        expect(batches).toEqual([[PREFAB_PATH], [NEVER_PATH]]);
    });
});

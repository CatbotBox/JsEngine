import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {sceneOf, sceneText} from "../testing/sceneDocuments";
import {AUDIO_CLIP_SIDECAR_FORMAT, AUDIO_CLIP_SIDECAR_SUFFIX, AUDIO_CLIP_SIDECAR_VERSION} from "../audio/audioClipSidecar";
import {preloadAssetReferences} from "./assetPreload";
import {AssetPreloadPolicy} from "./assetPreloadPolicy";
import {assetPreloadPolicySchemaMembers} from "./assetPreloadPolicySchema";
import {structFields} from "./componentSchemaBuilder";
import {assetReferencesOfFields, LOAD_ON_DEMAND_FIELD_KEY, sceneAssetPaths} from "./sceneAssetReferences";
import type {SceneAssetReference} from "./sceneAssetReferences";
import type {SceneDocument, SceneFieldValues} from "./sceneDocument";

const CLIP = "audioClip";
const PREFAB = "prefab";
const REGISTRY = engineRegistry();

class ClipEntry {
    public clip: object | undefined = undefined;
    public preload = AssetPreloadPolicy.AssetDefault;
    public loadOnDemand = false;
}

const ENTRY_FIELDS = structFields<ClipEntry>().asset("clip", CLIP, {preloadField: "preload"}).enum("preload", assetPreloadPolicySchemaMembers()).boolean("loadOnDemand").build();
const TEXT_ON_DEMAND_FIELDS = structFields<{clip: object | undefined, loadOnDemand: string}>().asset("clip", CLIP).string("loadOnDemand").build();

function entryReferences(...entries: SceneFieldValues[]): SceneAssetReference[] {
    return assetReferencesOfFields([{key: "entries", kind: "list", element: {kind: "struct", fields: ENTRY_FIELDS}}], {entries});
}

function entry(preload: string, loadOnDemand: boolean): SceneFieldValues {
    return {clip: {path: "a.wav"}, preload, [LOAD_ON_DEMAND_FIELD_KEY]: loadOnDemand};
}

function speakers(...sources: SceneFieldValues[]): SceneDocument {
    return sceneOf(...sources.map(source => ({components: {AudioSource: source}})));
}

function sidecarText(preload: boolean): string {
    return JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, preload});
}

async function preloadBatches(files: Readonly<Record<string, string>>, ...references: SceneAssetReference[]): Promise<string[][]> {
    const batches: string[][] = [];
    await preloadAssetReferences(references, REGISTRY, new MemoryPlatform({files}).files, async paths => {
        batches.push([...paths]);
    });
    return batches;
}

describe("asset references", () => {
    test("a preload field's saved name decides the reference's preload", () => {
        const document = speakers(
            {clip: {path: "a.wav"}, preload: "Always"},
            {clip: {path: "b.wav"}, preload: "Never"},
            {clip: {path: "c.wav"}, preload: "AssetDefault"},
            {clip: {path: "d.wav"}},
        );
        expect(sceneAssetPaths(document, REGISTRY)).toEqual([
            {kind: CLIP, path: "a.wav", preload: true},
            {kind: CLIP, path: "b.wav", preload: false},
            {kind: CLIP, path: "c.wav"},
            {kind: CLIP, path: "d.wav"},
        ]);
    });

    test("references to one file merge Always over the asset's default over Never", () => {
        const merged = (...preloads: string[]) => sceneAssetPaths(speakers(...preloads.map(preload => ({clip: {path: "a.wav"}, preload}))), REGISTRY);
        expect(merged("Never", "Never")).toEqual([{kind: CLIP, path: "a.wav", preload: false}]);
        expect(merged("Never", "AssetDefault")).toEqual([{kind: CLIP, path: "a.wav"}]);
        expect(merged("AssetDefault", "Never")).toEqual([{kind: CLIP, path: "a.wav"}]);
        expect(merged("Never", "Always", "AssetDefault")).toEqual([{kind: CLIP, path: "a.wav", preload: true}]);
    });

    test("preload and loadOnDemand merge independently, and a file also needed up front is not on demand", () => {
        const upFront = entry("AssetDefault", false);
        for (const onDemand of [entry("Never", true), entry("AssetDefault", true)]) {
            for (const order of [[onDemand, upFront], [upFront, onDemand]]) expect(entryReferences(...order)).toEqual([{kind: CLIP, path: "a.wav"}]);
        }
        expect(entryReferences(entry("Always", true), entry("Never", true))).toEqual([{kind: CLIP, path: "a.wav", loadOnDemand: true, preload: true}]);
        expect(entryReferences(entry("Never", false), entry("Never", true))).toEqual([{kind: CLIP, path: "a.wav", preload: false}]);
    });

    test("a loadOnDemand field that is not a boolean does not mark anything", () => {
        expect(assetReferencesOfFields(TEXT_ON_DEMAND_FIELDS, {clip: {path: "a.wav"}, [LOAD_ON_DEMAND_FIELD_KEY]: true})).toEqual([{kind: CLIP, path: "a.wav"}]);
    });
});

describe("preloadAssetReferences", () => {
    test("fetches existing sidecars first, never a missing one, then only the references that preload", async () => {
        const batches = await preloadBatches(
            {["lazy.wav" + AUDIO_CLIP_SIDECAR_SUFFIX]: sidecarText(false), ["eager.wav" + AUDIO_CLIP_SIDECAR_SUFFIX]: sidecarText(true), ["forced.wav" + AUDIO_CLIP_SIDECAR_SUFFIX]: sidecarText(false)},
            {kind: CLIP, path: "never.wav", preload: false},
            {kind: CLIP, path: "lazy.wav"},
            {kind: CLIP, path: "eager.wav"},
            {kind: CLIP, path: "plain.wav"},
            {kind: CLIP, path: "forced.wav", preload: true},
        );
        expect(batches).toEqual([["lazy.wav" + AUDIO_CLIP_SIDECAR_SUFFIX, "eager.wav" + AUDIO_CLIP_SIDECAR_SUFFIX], ["eager.wav", "plain.wav", "forced.wav"]]);
    });

    test("a reference that does not preload is not expanded, and a later reference that does still fetches the file", async () => {
        const files = {"speaker.prefab.json": JSON.stringify(speakers({clip: {path: "a.wav"}, preload: "Always"}))};
        expect(await preloadBatches(files, {kind: PREFAB, path: "speaker.prefab.json", preload: false})).toEqual([]);
        expect(await preloadBatches(files, {kind: CLIP, path: "a.wav", preload: false}, {kind: PREFAB, path: "speaker.prefab.json"})).toEqual([["speaker.prefab.json"], ["a.wav"]]);
    });

    test("an on-demand prefab's own file is fetched, but not what it references", async () => {
        const model = (path: string) => sceneText({components: {RenderMesh: {mesh: {path}}}});
        const files = {"small.prefab.json": model("small.obj"), "huge.prefab.json": model("huge.obj")};
        expect(await preloadBatches(files, {kind: PREFAB, path: "small.prefab.json"}, {kind: PREFAB, path: "huge.prefab.json", loadOnDemand: true}))
            .toEqual([["small.prefab.json", "huge.prefab.json"], ["small.obj"]]);
    });

    test("a sprite animation is preloaded first, then the sheet it names", async () => {
        const animation = {format: "jsengine-sprite-animation", version: 1, source: {sheet: "coin.png", frameWidth: 8, frameHeight: 8}, clips: [{name: "spin", frames: [0, 1], frameMs: 100, loop: "Loop"}]};
        expect(await preloadBatches({"coin.spriteanim.json": JSON.stringify(animation)}, {kind: "spriteAnimation", path: "coin.spriteanim.json"})).toEqual([["coin.spriteanim.json"], ["coin.png"]]);
    });
});

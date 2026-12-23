import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "@jsengine/engine/animation";
import type {EditorAssetTypeDescription, EditorComponentDescription} from "../../editorProtocol";
import {schema} from "./inspectorFixtures";

export const WAYPOINTS = "Waypoints";
export const ART = "Art";
export const LIMITS = "Limits";
export const IMAGE_ASSET_TYPE = "spriteImage";
export const ANIMATION_ASSET_TYPE = "spriteAnimation";
export const DOT_IMAGE = "art/dot.pattern.json";
export const RING_IMAGE = "art/ring.png";
export const WAVE_ANIMATION = "art/wave.spriteanim.json";
export const WAVE_CLIPS: readonly string[] = ["idle", "wave"];

const NO_BUILT_IN_PATHS: readonly string[] = [];
const NOT_DATA_ASSET = false;

function assetType(name: string, fileSuffixes: readonly string[]): EditorAssetTypeDescription {
    return {name, fileSuffixes, builtInPaths: NO_BUILT_IN_PATHS, dataAsset: NOT_DATA_ASSET};
}

export const FIELD_ASSET_TYPES: readonly EditorAssetTypeDescription[] = [
    assetType(IMAGE_ASSET_TYPE, [".png", ".pattern.json"]),
    assetType(ANIMATION_ASSET_TYPE, [".spriteanim.json"]),
];

export const FIELD_SCHEMAS: readonly EditorComponentDescription[] = [
    schema(WAYPOINTS, [
        {key: "stops", kind: "list", element: {kind: "struct", typeName: "Stop", fields: [{key: "label", kind: "string", nullable: false}, {key: "wait", kind: "number"}]}, elementDefault: {label: "", wait: 0}},
        {key: "home", kind: "struct", nullable: true, typeName: "Home", fields: [{key: "x", kind: "number"}], presentDefault: {x: 0}},
    ]),
    schema(ART, [
        {key: "image", kind: "asset", assetType: IMAGE_ASSET_TYPE},
        {key: "animation", kind: "asset", assetType: ANIMATION_ASSET_TYPE},
        {key: "clip", kind: "string", nullable: false, typeName: "AnimationClip"},
    ]),
    schema(LIMITS, [
        {key: "cap", kind: "number", nullable: true},
        {key: "max", kind: "number", uncapped: true},
    ]),
];

export const FIXTURE_FILES: ReadonlyMap<string, string> = new Map([
    [DOT_IMAGE, "{}"],
    [RING_IMAGE, ""],
    ["notes/readme.md", ""],
    [WAVE_ANIMATION, JSON.stringify({format: SPRITE_ANIMATION_FILE_FORMAT, version: SPRITE_ANIMATION_FILE_VERSION, source: {images: [DOT_IMAGE]}, clips: WAVE_CLIPS.map(name => ({name, frames: [0], frameMs: 100, loop: "Loop"}))})],
]);

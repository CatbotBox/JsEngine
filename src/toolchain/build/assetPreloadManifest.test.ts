import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {AUDIO_CLIP_SIDECAR_FORMAT, AUDIO_CLIP_SIDECAR_SUFFIX, AUDIO_CLIP_SIDECAR_VERSION} from "../../engine/audio/audioClipSidecar";
import {serializeSpriteImageSidecar, spriteImageSidecarPathOf} from "../../engine/rendering/2d/spriteImageSidecar";
import {inflate} from "../../engine/rendering/3d";
import {ComponentSchemaRegistry, registerEngineComponentSchemas, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene";
import type {SceneFieldValues} from "../../engine/scene";
import {fsFileSource} from "../../engine/testing/fsFileSource";
import type {SyncFileSystem} from "../../engine/testing/fsFileSource";
import type {ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {buildProjectAssetManifest} from "./projectAssets";

const PROJECT_DIRECTORY = "games/demo";
const HUM_PATH = "sounds/hum.wav";
const BEEP_PATH = "sounds/beep.wav";
const HUM_SIDECAR_PATH = HUM_PATH + AUDIO_CLIP_SIDECAR_SUFFIX;
const SCENE_PATH = "scenes/main.scene.json";
const OTHER_SCENE_PATH = "scenes/other.scene.json";
const SPLASH_IMAGE_PATH = "art/logo.png";
const SPLASH_SIDECAR_PATH = spriteImageSidecarPathOf(SPLASH_IMAGE_PATH);
const UP_FRONT = "up front";
const LAZY = "lazy";
const disk = {files: fsFileSource(require("fs") as SyncFileSystem), inflate};

function sitePath(path: string): string {
    return `${PROJECT_DIRECTORY}/${path}`;
}

function writeProjectFile(root: string, path: string, text: string): void {
    const target = join(root, PROJECT_DIRECTORY, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, text);
}

function speakerScene(...sources: SceneFieldValues[]): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: sources.map((source, index) => ({id: index + 1, name: `speaker ${index}`, enabled: true, components: {AudioSource: source}})),
    });
}

function withSplash(splash: object): (root: string) => void {
    return root => {
        writeProjectFile(root, SPLASH_IMAGE_PATH, "PNG logo");
        writeProjectFile(root, PROJECT_MANIFEST_FILE, JSON.stringify({name: "Game", splash}));
    };
}

function hidesHum(root: string): void {
    writeProjectFile(root, HUM_SIDECAR_PATH, JSON.stringify({format: AUDIO_CLIP_SIDECAR_FORMAT, version: AUDIO_CLIP_SIDECAR_VERSION, preload: false}));
}

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

function flagsOf(manifest: ProjectAssetManifest): Readonly<Record<string, string>> {
    return Object.fromEntries(manifest.files.map(file => [file.path, file.lazy === true ? LAZY : UP_FRONT]));
}

function builtManifest(scenes: Readonly<Record<string, string>>, prepare: (root: string) => void = () => undefined): ProjectAssetManifest {
    const root = mkdtempSync(join(tmpdir(), "jsengine-preload-"));
    try {
        writeProjectFile(root, HUM_PATH, "RIFF hum");
        writeProjectFile(root, BEEP_PATH, "RIFF beep");
        for (const path of Object.keys(scenes)) writeProjectFile(root, path, scenes[path]);
        prepare(root);
        return buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry());
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
}

function manifestOf(scenes: Readonly<Record<string, string>>, prepare: (root: string) => void = () => undefined): Readonly<Record<string, string>> {
    return flagsOf(builtManifest(scenes, prepare));
}

describe("the asset manifest and per-reference preload", () => {
    test("a clip whose sidecar says not to preload is lazy, and the sidecar itself is up front", () => {
        expect(manifestOf({[SCENE_PATH]: speakerScene({clip: {path: HUM_PATH}}, {clip: {path: BEEP_PATH}})}, hidesHum)).toEqual({
            [sitePath(BEEP_PATH)]: UP_FRONT,
            [sitePath(HUM_PATH)]: LAZY,
            [sitePath(HUM_SIDECAR_PATH)]: UP_FRONT,
        });
    });

    test("a clip without a sidecar is up front", () => {
        expect(manifestOf({[SCENE_PATH]: speakerScene({clip: {path: HUM_PATH}})})).toEqual({[sitePath(HUM_PATH)]: UP_FRONT});
    });

    test("one reference that says Always puts a clip up front despite its sidecar", () => {
        const scenes = {[SCENE_PATH]: speakerScene({clip: {path: HUM_PATH}}), [OTHER_SCENE_PATH]: speakerScene({clip: {path: HUM_PATH}, preload: "Always"})};
        expect(manifestOf(scenes, hidesHum)).toEqual({[sitePath(HUM_PATH)]: UP_FRONT, [sitePath(HUM_SIDECAR_PATH)]: UP_FRONT});
    });

    test("references that all say Never leave a clip lazy without a sidecar", () => {
        const scenes = {[SCENE_PATH]: speakerScene({clip: {path: BEEP_PATH}, preload: "Never"}), [OTHER_SCENE_PATH]: speakerScene({clip: {path: BEEP_PATH}, preload: "Never"})};
        expect(manifestOf(scenes)).toEqual({[sitePath(BEEP_PATH)]: LAZY});
    });

    test("the manifest's splash image is up front though no scene names it, and a splash without one adds nothing", () => {
        expect(manifestOf({}, withSplash({image: SPLASH_IMAGE_PATH}))).toEqual({[sitePath(SPLASH_IMAGE_PATH)]: UP_FRONT});
        expect(manifestOf({}, withSplash({text: "Studio"}))).toEqual({});
    });

    test("the splash image is listed as a splash file, fetched before the rest; a game without a splash image lists none", () => {
        const scenes = {[SCENE_PATH]: speakerScene({clip: {path: HUM_PATH}})};
        expect(builtManifest(scenes, withSplash({image: SPLASH_IMAGE_PATH})).splashFiles).toEqual([sitePath(SPLASH_IMAGE_PATH)]);
        expect(builtManifest(scenes, withSplash({text: "Studio"})).splashFiles).toBeUndefined();
        expect(builtManifest(scenes).splashFiles).toBeUndefined();
    });

    test("a splash image's sidecar is up front and fetched with the image", () => {
        const withSidecar = (root: string): void => {
            withSplash({image: SPLASH_IMAGE_PATH})(root);
            writeProjectFile(root, SPLASH_SIDECAR_PATH, serializeSpriteImageSidecar({pixelsPerUnit: 2}));
        };
        expect(manifestOf({}, withSidecar)).toEqual({[sitePath(SPLASH_IMAGE_PATH)]: UP_FRONT, [sitePath(SPLASH_SIDECAR_PATH)]: UP_FRONT});
        expect(builtManifest({}, withSidecar).splashFiles).toEqual([sitePath(SPLASH_IMAGE_PATH), sitePath(SPLASH_SIDECAR_PATH)]);
    });

    test("a sidecar that does not parse fails the manifest naming it", () => {
        expect(() => manifestOf({[SCENE_PATH]: speakerScene({clip: {path: HUM_PATH}})}, root => writeProjectFile(root, HUM_SIDECAR_PATH, "{}"))).toThrow(HUM_SIDECAR_PATH);
    });
});

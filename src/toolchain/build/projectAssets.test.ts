import {mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION} from "../../engine/animation/easeCurveFile";
import {inflate, meshCachePathFor} from "../../engine/rendering/3d";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "../../engine/animation/spriteAnimationFile";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene";
import type {SceneDocument} from "../../engine/scene";
import {dataAssetText} from "../../engine/testing/sceneDocuments";
import {engineRegistry} from "../../engine/testing/engineRegistry";
import {fsFileSource} from "../../engine/testing/fsFileSource";
import type {SyncFileSystem} from "../../engine/testing/fsFileSource";
import type {AssetManifestPrefab, ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {writeFileUnder} from "../testing/projectFixture";
import {buildProjectAssetManifest} from "./projectAssets";

const PROJECT_DIRECTORY = "games/demo";
const BIG_CACHE = `${PROJECT_DIRECTORY}/${meshCachePathFor("big.obj")}`;
const SMALL_CACHE = `${PROJECT_DIRECTORY}/${meshCachePathFor("small.obj")}`;
const SMALL_STRIP_TRIANGLES = 1;
const BIG_STRIP_TRIANGLES = 400;
const ROOT_ENTITY_ID = 1;
const ON_DEMAND_BYTES = 4096;
const SHEET_BYTES = ON_DEMAND_BYTES + 1;
const FRAME_SIZE = 8;
const FRAME_MS = 100;
const ANIMATION_PATH = "anim/coin.spriteanim.json";
const SHEET_PATH = "sprites/coin.png";
const COIN_PREFAB_PATH = "prefabs/coin.prefab.json";
const CURVE_PATH = "curves/hop.curve.json";
const disk = {files: fsFileSource(require("fs") as SyncFileSystem), inflate};

interface ModelFixture {
    readonly name: string;
    readonly triangles: number;
}

const SMALL: ModelFixture = {name: "small", triangles: SMALL_STRIP_TRIANGLES};
const BIG: ModelFixture = {name: "big", triangles: BIG_STRIP_TRIANGLES};

function triangleStripObj(triangles: number): string {
    const lines = ["mtllib shared.mtl", "usemtl m"];
    for (let i = 0; i < triangles + 2; i++) lines.push(`v ${i} ${i % 2} ${i * 0.5}`);
    for (let i = 1; i <= triangles; i++) lines.push(`f ${i} ${i + 1} ${i + 2}`);
    return lines.join("\n") + "\n";
}

function prefabPathOf(model: ModelFixture): string {
    return `prefabs/${model.name}.prefab.json`;
}

function modelPrefab(model: ModelFixture): SceneDocument {
    return {
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{
            id: ROOT_ENTITY_ID,
            name: model.name,
            enabled: true,
            components: {RenderMesh: {mesh: {path: `${model.name}.obj`}, color: "#ffffff", faceCulling: "BackFaces"}},
        }],
    };
}

function writeProjectFile(root: string, path: string, text: string): void {
    writeFileUnder(join(root, PROJECT_DIRECTORY), path, text);
}

function fetchedBytes(manifest: ProjectAssetManifest, prefab: AssetManifestPrefab): number {
    const byPath = new Map(manifest.files.map(file => [file.path, file]));
    return prefab.files.map(path => byPath.get(path)!).filter(file => file.statOnly !== true).reduce((sum, file) => sum + file.size, 0);
}

function flagsOf(manifest: ProjectAssetManifest): Readonly<Record<string, string>> {
    return Object.fromEntries(manifest.files.map(file => [file.path, file.statOnly === true ? "stat-only" : file.lazy === true ? "lazy" : "up front"]));
}

function animatedCoin(): SceneDocument {
    return {
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{
            id: ROOT_ENTITY_ID,
            name: "coin",
            enabled: true,
            components: {
                Sprite: {image: null, tint: "#ffffff", opacity: 1},
                SpriteAnimator: {animation: {path: ANIMATION_PATH}, clip: "", speed: 1, playing: true, timeMs: 0},
            },
        }],
    };
}

function coinAnimationText(): string {
    return JSON.stringify({
        format: SPRITE_ANIMATION_FILE_FORMAT,
        version: SPRITE_ANIMATION_FILE_VERSION,
        source: {sheet: SHEET_PATH, frameWidth: FRAME_SIZE, frameHeight: FRAME_SIZE},
        clips: [{name: "spin", frames: [0, 1], frameMs: FRAME_MS, loop: "Loop"}],
    });
}

function withAnimatedCoin(documentPath: string, animationText: string, run: (root: string) => void): void {
    const root = mkdtempSync(join(tmpdir(), "jsengine-assets-"));
    try {
        writeProjectFile(root, documentPath, JSON.stringify(animatedCoin()));
        writeProjectFile(root, ANIMATION_PATH, animationText);
        writeProjectFile(root, SHEET_PATH, "x".repeat(SHEET_BYTES));
        run(root);
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
}

function withModels(run: (root: string) => void): void {
    const root = mkdtempSync(join(tmpdir(), "jsengine-assets-"));
    try {
        writeProjectFile(root, "shared.mtl", "newmtl m\nKd 1 1 1\n");
        for (const model of [SMALL, BIG]) {
            writeProjectFile(root, `${model.name}.obj`, triangleStripObj(model.triangles));
            writeProjectFile(root, prefabPathOf(model), JSON.stringify(modelPrefab(model)));
        }
        run(root);
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
}

describe("buildProjectAssetManifest", () => {
    test("records the files each prefab's meshes read, keeping the sources behind a fresh mesh cache stat-only", () => {
        withModels(root => {
            const manifest = buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry());
            expect(manifest.prefabs.map(prefab => [prefab.name, prefab.path, prefab.meshes])).toEqual([
                ["big", prefabPathOf(BIG), [`${PROJECT_DIRECTORY}/big.obj`]],
                ["small", prefabPathOf(SMALL), [`${PROJECT_DIRECTORY}/small.obj`]],
            ]);
            const [big, small] = manifest.prefabs;
            expect(big.files).toEqual([BIG_CACHE, `${PROJECT_DIRECTORY}/big.obj`, `${PROJECT_DIRECTORY}/shared.mtl`].sort());
            expect(fetchedBytes(manifest, big)).toBeGreaterThan(fetchedBytes(manifest, small));
            expect(Object.values(flagsOf(manifest)).includes("lazy")).toBe(false);
        });
    });

    test("a prefab whose own files pass the on-demand size is fetched when the game loads it; shared and stat-only files are not", () => {
        withModels(root => {
            expect(flagsOf(buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry(), ON_DEMAND_BYTES))).toEqual({
                [`${PROJECT_DIRECTORY}/big.obj`]: "stat-only",
                [BIG_CACHE]: "lazy",
                [`${PROJECT_DIRECTORY}/shared.mtl`]: "up front",
                [`${PROJECT_DIRECTORY}/small.obj`]: "stat-only",
                [SMALL_CACHE]: "up front",
            });
        });
    });

    test("a mesh a scene names directly is fetched up front even when it is large", () => {
        withModels(root => {
            writeProjectFile(root, "scenes/main.scene.json", JSON.stringify(modelPrefab(BIG)));
            expect(flagsOf(buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry(), ON_DEMAND_BYTES))[BIG_CACHE]).toBe("up front");
        });
    });

    test("a sprite animation a scene names brings the sheet it names, both fetched up front", () => {
        withAnimatedCoin("scenes/main.scene.json", coinAnimationText(), root => {
            expect(flagsOf(buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry(), ON_DEMAND_BYTES))).toEqual({
                [`${PROJECT_DIRECTORY}/${ANIMATION_PATH}`]: "up front",
                [`${PROJECT_DIRECTORY}/${SHEET_PATH}`]: "up front",
            });
        });
    });

    test("a sprite animation only an on-demand prefab names is fetched with that prefab, sheet included", () => {
        withAnimatedCoin(COIN_PREFAB_PATH, coinAnimationText(), root => {
            const manifest = buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry(), ON_DEMAND_BYTES);
            expect(flagsOf(manifest)).toEqual({
                [`${PROJECT_DIRECTORY}/${ANIMATION_PATH}`]: "lazy",
                [`${PROJECT_DIRECTORY}/${SHEET_PATH}`]: "lazy",
            });
            expect(manifest.prefabs.map(prefab => [prefab.path, prefab.files])).toEqual([
                [COIN_PREFAB_PATH, [`${PROJECT_DIRECTORY}/${ANIMATION_PATH}`, `${PROJECT_DIRECTORY}/${SHEET_PATH}`]],
            ]);
        });
    });

    test("a sprite animation it cannot read fails the build naming the file", () => {
        withAnimatedCoin("scenes/main.scene.json", JSON.stringify({format: SPRITE_ANIMATION_FILE_FORMAT, version: SPRITE_ANIMATION_FILE_VERSION}), root => {
            expect(() => buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry()))
                .toThrow(`could not read the files that ${PROJECT_DIRECTORY}/${ANIMATION_PATH} names: `);
        });
    });

    test("font files are listed wherever they stand in the project and fetched when a game loads them, named by an asset or not", () => {
        const root = mkdtempSync(join(tmpdir(), "jsengine-assets-"));
        try {
            for (const path of ["fonts/body.woff2", "fonts/title.TTF", "art/mono.otf", "fonts/LICENSE.txt", "node_modules/other/font.ttf"]) writeProjectFile(root, path, "font");
            const text = {family: "Body", files: [{file: {path: "fonts/body.woff2"}, weight: "normal", style: "normal"}], fallbackFamilies: []};
            writeProjectFile(root, "assets/fonts.asset.json", dataAssetText("UiFonts", {text}));
            expect(flagsOf(buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry())))
                .toEqual(Object.fromEntries(["art/mono.otf", "fonts/body.woff2", "fonts/title.TTF"].map(path => [`${PROJECT_DIRECTORY}/${path}`, "lazy"])));
        } finally {
            rmSync(root, {recursive: true, force: true});
        }
    });

    test("an ease curve file a scene names is copied up front", () => {
        const root = mkdtempSync(join(tmpdir(), "jsengine-assets-"));
        try {
            writeProjectFile(root, CURVE_PATH, JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys: [{time: 0, value: 0, inTangent: 1, outTangent: 1}]}));
            writeProjectFile(root, "scenes/main.scene.json", JSON.stringify({
                format: SCENE_DOCUMENT_FORMAT,
                version: SCENE_DOCUMENT_VERSION,
                entities: [{id: ROOT_ENTITY_ID, name: "hopper", enabled: true, components: {TweenPositionCurve: {curve: {path: CURVE_PATH}}}}],
            }));
            expect(flagsOf(buildProjectAssetManifest(root, PROJECT_DIRECTORY, disk, engineRegistry()))).toEqual({[`${PROJECT_DIRECTORY}/${CURVE_PATH}`]: "up front"});
        } finally {
            rmSync(root, {recursive: true, force: true});
        }
    });
});

import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {MemoryFileSource} from "../testing/memoryPlatform";
import {commandBufferOf, Component, World} from "../core";
import type {Entity} from "../core";
import {asFloat32Array} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {Sprite} from "../rendering/2d/sprite";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "../rendering/2d/spritePatternFile";
import {componentSchema} from "./componentSchemaBuilder";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {PrefabAsset} from "./prefabAsset";
import {PrefabSpawner, prefabSpawnerOf} from "./prefabSpawner";
import type {PrefabSourcePathReceiver} from "./prefabSpawner";
import type {SpawnedPrefab} from "./prefabTemplate";
import {platformSceneAssetLoader} from "./sceneAssets";
import type {SceneAssetLoader} from "./sceneAssets";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import type {SceneEntityRecord, SceneFieldValues} from "./sceneDocument";
import {deserializeInto} from "./sceneDeserialization";

const PREFAB_PATH = "prefabs/thing.prefab.json";
const PATTERN_PATH = "sprites/thing.pattern.json";
const ROOT_XYZ = [1, 2, 3];
const CHILD_XYZ = [4, 5, 6];
const ROOT_ROWS = ["#.", ".#"];
const TINT = "#ff8000";
const TINT_RGB = 0xFF8000;
const SPAWNED_X = 9;
const SECOND_ID = FIRST_SCENE_ENTITY_ID + 1;
const THIRD_ID = FIRST_SCENE_ENTITY_ID + 2;
const FOURTH_ID = FIRST_SCENE_ENTITY_ID + 3;
const FIFTH_ID = FIRST_SCENE_ENTITY_ID + 4;
const FIRST_SIBLING = 0;
const SECOND_SIBLING = 1;
const THIRD_SIBLING = 2;
const ENABLED = true;
const DISABLED = false;

interface Setup {
    readonly world: World;
    readonly spawner: PrefabSpawner;
}

function setup(): Setup {
    const world = new World({platform: new MemoryPlatform()});
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return {world, spawner: prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}))};
}

function record(id: number, name: string, components: {readonly [typeName: string]: SceneFieldValues}, enabled: boolean = ENABLED): SceneEntityRecord {
    return {id, name, enabled, components};
}

function prefabOf(...entities: readonly SceneEntityRecord[]): PrefabAsset {
    return new PrefabAsset(PREFAB_PATH, parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities}));
}

function patternFileText(rows: readonly string[]): string {
    return JSON.stringify({format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, rows, palette: [{char: "#", rgb: TINT}]});
}

function patternedRoot(): SceneEntityRecord {
    return record(FIRST_SCENE_ENTITY_ID, "thing", {
        LocalPosition: {xyz: ROOT_XYZ},
        Sprite: {image: {rows: ROOT_ROWS, palette: [{char: "#", rgb: TINT}]}, tint: TINT, opacity: 1},
    });
}

function playback(world: World): void {
    commandBufferOf(world).playback(world.entityManager);
}

function childRecord(id: number, name: string, parentId: number): SceneEntityRecord {
    return record(id, name, {LocalPosition: {xyz: CHILD_XYZ}, Parent: {entity: parentId}});
}

function siblingOrderedPrefab(): PrefabAsset {
    return prefabOf(
        record(FIRST_SCENE_ENTITY_ID, "root", {LocalPosition: {xyz: ROOT_XYZ}}),
        {...childRecord(SECOND_ID, "last", FIRST_SCENE_ENTITY_ID), siblingIndex: THIRD_SIBLING},
        {...childRecord(THIRD_ID, "first", FIRST_SCENE_ENTITY_ID), siblingIndex: FIRST_SIBLING},
        {...childRecord(FOURTH_ID, "middle", FIRST_SCENE_ENTITY_ID), siblingIndex: SECOND_SIBLING},
        childRecord(FIFTH_ID, "under first", THIRD_ID),
    );
}

function childNamesOf(world: World, parent: Entity): (string | undefined)[] {
    const entityManager = world.entityManager;
    return (entityManager.getComponent<Children>(parent, Children)?.children ?? []).map(child => entityManager.nameOf(child));
}

function spawnedNamed(world: World, spawned: SpawnedPrefab, name: string): Entity {
    return spawned.entities.find(entity => world.entityManager.nameOf(entity) === name)!;
}

function positionOf(world: World, entity: Entity): number[] {
    return Array.from(asFloat32Array(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz));
}

describe("PrefabSpawner", () => {
    test("spawns through a command buffer: nothing exists until playback, then the authored values arrive with the caller's changes", () => {
        const {world, spawner} = setup();
        const spawned = spawner.spawn(commandBufferOf(world), prefabOf(patternedRoot()));
        spawned.rootComponent(LocalPosition).x = SPAWNED_X;
        expect(world.entityManager.exists(spawned.root)).toBe(false);
        playback(world);
        expect(world.entityManager.nameOf(spawned.root)).toBe("thing");
        expect(positionOf(world, spawned.root)).toEqual([SPAWNED_X, ROOT_XYZ[1], ROOT_XYZ[2]]);
        expect(world.entityManager.getComponent<Sprite>(spawned.root, Sprite)!.tint).toBe(TINT_RGB);
        expect(world.entityManager.getComponent<Sprite>(spawned.root, Sprite)!.image?.pattern?.rows).toEqual(ROOT_ROWS);
    });

    test("spawns at once through the entity manager", () => {
        const {world, spawner} = setup();
        const spawned = spawner.spawn(world.entityManager, prefabOf(patternedRoot()));
        expect(positionOf(world, spawned.root)).toEqual(ROOT_XYZ);
    });

    test("every spawn gets its own mutable values and shares the one pattern image its prefab decoded", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf(patternedRoot());
        const first = spawner.spawn(world.entityManager, prefab);
        const second = spawner.spawn(world.entityManager, prefab);
        const firstSprite = first.rootComponent(Sprite), secondSprite = second.rootComponent(Sprite);
        expect(firstSprite).not.toBe(secondSprite);
        expect(firstSprite.image).toBeDefined();
        expect(secondSprite.image).toBe(firstSprite.image);
        expect(spawner.templateOf(prefab).rootComponentDefaults(Sprite)?.image).toBe(firstSprite.image);
        first.rootComponent(LocalPosition).x = SPAWNED_X;
        expect(positionOf(world, second.root)).toEqual(ROOT_XYZ);
    });

    test("spawns of a prefab whose sprite names a pattern file share the image loaded once from that file", () => {
        const platform = new MemoryPlatform({files: {[PATTERN_PATH]: patternFileText(ROOT_ROWS)}});
        const world = new World({platform});
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const spawner = prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: platform.files, inflate: platform.inflate}));
        const filed = (name: string): SceneEntityRecord => record(FIRST_SCENE_ENTITY_ID, name, {LocalPosition: {xyz: ROOT_XYZ}, Sprite: {image: {path: PATTERN_PATH}, tint: TINT, opacity: 1}});
        const first = spawner.spawn(world.entityManager, prefabOf(filed("first"))).rootComponent(Sprite).image;
        const second = spawner.spawn(world.entityManager, prefabOf(filed("second"))).rootComponent(Sprite).image;
        expect([first?.sourcePath, first?.pattern?.rows]).toEqual([PATTERN_PATH, ROOT_ROWS]);
        expect(second).toBe(first);
    });

    test("compiles a prefab once and reads its root defaults without spawning", () => {
        const {spawner} = setup();
        const prefab = prefabOf(patternedRoot());
        const template = spawner.templateOf(prefab);
        expect(spawner.templateOf(prefab)).toBe(template);
        expect(Array.from(asFloat32Array(template.rootComponentDefaults(LocalPosition)!.xyz))).toEqual(ROOT_XYZ);
        expect(template.rootComponentDefaults(Parent)).toBeUndefined();
    });

    test("parents a spawned child to its spawned root and keeps authored disabled entities disabled", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf(
            record(FIRST_SCENE_ENTITY_ID, "root", {LocalPosition: {xyz: ROOT_XYZ}}),
            record(SECOND_ID, "child", {LocalPosition: {xyz: CHILD_XYZ}, Parent: {entity: FIRST_SCENE_ENTITY_ID}}, DISABLED),
        );
        const spawned = spawner.spawn(commandBufferOf(world), prefab);
        playback(world);
        const [root, child] = spawned.entities;
        expect(spawned.root).toBe(root);
        expect(world.entityManager.getComponent<Parent>(child, Parent)!.entity).toBe(root);
        expect(world.entityManager.isEnabled(child)).toBe(false);
        expect(positionOf(world, child)).toEqual(CHILD_XYZ);
    });

    test("lists a spawned prefab's children in the prefab's sibling order, at once through the entity manager and at playback through a command buffer", () => {
        const {world, spawner} = setup();
        const prefab = siblingOrderedPrefab();
        const direct = spawner.spawn(world.entityManager, prefab);
        expect(childNamesOf(world, direct.root)).toEqual(["first", "middle", "last"]);
        expect(childNamesOf(world, spawnedNamed(world, direct, "first"))).toEqual(["under first"]);
        const buffered = spawner.spawn(commandBufferOf(world), prefab);
        playback(world);
        expect(childNamesOf(world, buffered.root)).toEqual(["first", "middle", "last"]);
        expect(childNamesOf(world, spawnedNamed(world, buffered, "first"))).toEqual(["under first"]);
    });

    test("names the prefab and the missing component when the root lacks one", () => {
        const {world, spawner} = setup();
        const spawned = spawner.spawn(world.entityManager, prefabOf(patternedRoot()));
        expect(() => spawned.rootComponent(Parent)).toThrow(`Prefab "${PREFAB_PATH}" has no Parent on its root entity`);
    });

    test("refuses a prefab without exactly one root, an unregistered component and an unknown field", () => {
        const {spawner} = setup();
        const twoRoots = prefabOf(patternedRoot(), record(SECOND_ID, "other", {LocalPosition: {xyz: ROOT_XYZ}}));
        expect(() => spawner.templateOf(twoRoots)).toThrow(`Prefab "${PREFAB_PATH}" needs exactly one root entity; it has 2`);
        const unknownType = prefabOf(record(FIRST_SCENE_ENTITY_ID, "thing", {Missing: {}}));
        expect(() => spawner.templateOf(unknownType)).toThrow(`Prefab "${PREFAB_PATH}" entities[0].components.Missing: the component type "Missing" is not registered`);
        const unknownField = prefabOf(record(FIRST_SCENE_ENTITY_ID, "thing", {LocalPosition: {xyz: ROOT_XYZ, w: 1}}));
        expect(() => spawner.templateOf(unknownField)).toThrow(`Prefab "${PREFAB_PATH}" entities[0].components.LocalPosition: LocalPosition has no field "w"`);
    });

    test("skips another backend's types in a prefab and names the keep list for an unknown one", () => {
        const world = new World({platform: new MemoryPlatform()});
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        registry.registerOtherBackendTypeNames(["GpuSurfaceShader"]);
        const spawner = prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        const shaded = prefabOf(record(FIRST_SCENE_ENTITY_ID, "shaded", {LocalPosition: {xyz: ROOT_XYZ}, GpuSurfaceShader: {}}));
        expect(spawner.templateOf(shaded).sourcePath).toBe(PREFAB_PATH);
        const unknown = prefabOf(record(FIRST_SCENE_ENTITY_ID, "thing", {Missing: {}}));
        expect(() => spawner.templateOf(unknown)).toThrow(`add "Missing" to "keep" in jsengine.project.json`);
    });

    test("is created only with a registry and an asset loader", () => {
        const {world} = setup();
        expect(() => world.resources.getOrCreate(PrefabSpawner)).not.toThrow();
        expect(() => new World({platform: new MemoryPlatform()}).resources.getOrCreate(PrefabSpawner)).toThrow("PrefabSpawner needs a schema registry and an asset loader");
    });
});

interface FileSetup extends Setup {
    readonly files: MemoryFileSource;
    readonly loader: SceneAssetLoader;
}

function prefabFileText(...entities: readonly SceneEntityRecord[]): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities});
}

function rootAt(xyz: readonly number[]): SceneEntityRecord {
    return record(FIRST_SCENE_ENTITY_ID, "thing", {LocalPosition: {xyz: [...xyz]}});
}

function fileSetup(): FileSetup {
    const platform = new MemoryPlatform({files: {[PREFAB_PATH]: prefabFileText(rootAt(ROOT_XYZ))}});
    const world = new World({platform});
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    const loader = platformSceneAssetLoader({files: platform.files, inflate: platform.inflate});
    return {world, spawner: prefabSpawnerOf(world, registry, loader), files: platform.files as MemoryFileSource, loader};
}

describe("prefab reloads", () => {
    test("reloadPrefab rewrites the loaded PrefabAsset in place under any spelling of its path, so holders spawn the file's new content", () => {
        const {world, spawner, files, loader} = fileSetup();
        const prefab = loader.loadPrefab(PREFAB_PATH);
        const before = spawner.templateOf(prefab);
        expect(positionOf(world, spawner.spawn(world.entityManager, prefab).root)).toEqual(ROOT_XYZ);

        files.set(PREFAB_PATH, prefabFileText(rootAt(CHILD_XYZ)));
        expect(loader.reloadPrefab(`./${PREFAB_PATH}`)).toBe(true);
        expect(loader.loadPrefab(PREFAB_PATH)).toBe(prefab);
        expect(spawner.templateOf(prefab)).not.toBe(before);
        expect(positionOf(world, spawner.spawn(world.entityManager, prefab).root)).toEqual(CHILD_XYZ);
        expect(spawner.templateOf(prefab)).toBe(spawner.templateOf(prefab));
    });

    test("reloadPrefab leaves a path no prefab was loaded from unloaded, and keeps the loaded document when the file no longer parses", () => {
        const {files, loader} = fileSetup();
        expect(loader.isPrefabLoaded(PREFAB_PATH)).toBe(false);
        expect(loader.reloadPrefab(PREFAB_PATH)).toBe(false);
        expect(loader.isPrefabLoaded(PREFAB_PATH)).toBe(false);

        const prefab = loader.loadPrefab(PREFAB_PATH);
        const document = prefab.document;
        expect(loader.isPrefabLoaded(`./${PREFAB_PATH}`)).toBe(true);
        files.set(PREFAB_PATH, JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION}));
        expect(() => loader.reloadPrefab(PREFAB_PATH)).toThrow(`Scene document "${PREFAB_PATH}": entities must be an array`);
        expect(prefab.document).toBe(document);
    });
});

const NO_SOURCE_PATH = "";
const AUTHORED_LEVEL = 4;

class SourceTagged extends Component implements PrefabSourcePathReceiver {
    public static readonly receivesPrefabSourcePath = true;

    public level = 1;
    public prefabSourcePath = NO_SOURCE_PATH;
}

class Untagged extends Component {
    public prefabSourcePath = NO_SOURCE_PATH;
}

function taggedSetup(): Setup & {readonly registry: ComponentSchemaRegistry} {
    const world = new World({platform: new MemoryPlatform()});
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registry.register(componentSchema(SourceTagged, "SourceTagged").integer("level").build());
    registry.register(componentSchema(Untagged, "Untagged").build());
    return {world, registry, spawner: prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}))};
}

function taggedPrefab(): PrefabAsset {
    return prefabOf(
        record(FIRST_SCENE_ENTITY_ID, "root", {SourceTagged: {level: AUTHORED_LEVEL}, Untagged: {}}),
        record(SECOND_ID, "child", {SourceTagged: {}, Parent: {entity: FIRST_SCENE_ENTITY_ID}}),
    );
}

describe("prefab source paths", () => {
    test("a root component that receives the prefab source path carries it on every spawned copy, next to its authored fields", () => {
        const {world, spawner} = taggedSetup();
        const prefab = taggedPrefab();
        const first = spawner.spawn(world.entityManager, prefab);
        const second = spawner.spawn(commandBufferOf(world), prefab);
        playback(world);
        for (const spawned of [first, second]) {
            const tagged = world.entityManager.getComponent<SourceTagged>(spawned.root, SourceTagged)!;
            expect(tagged.prefabSourcePath).toBe(PREFAB_PATH);
            expect(tagged.level).toBe(AUTHORED_LEVEL);
        }
        expect(spawner.templateOf(prefab).rootComponentDefaults(SourceTagged)?.prefabSourcePath).toBe(PREFAB_PATH);
    });

    test("non-root copies and components without the static flag keep their own value", () => {
        const {world, spawner} = taggedSetup();
        const spawned = spawner.spawn(world.entityManager, taggedPrefab());
        expect(world.entityManager.getComponent<SourceTagged>(spawned.entities[1], SourceTagged)!.prefabSourcePath).toBe(NO_SOURCE_PATH);
        expect(spawned.rootComponent(Untagged).prefabSourcePath).toBe(NO_SOURCE_PATH);
    });

    test("a scene-placed copy has an empty source path", () => {
        const {world, registry} = taggedSetup();
        const document = parseSceneDocument({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
            record(FIRST_SCENE_ENTITY_ID, "placed", {SourceTagged: {level: AUTHORED_LEVEL}}),
        ]});
        const loaded = deserializeInto(world, registry, document);
        expect(world.entityManager.getComponent<SourceTagged>(loaded.entities[0], SourceTagged)!.prefabSourcePath).toBe(NO_SOURCE_PATH);
    });
});

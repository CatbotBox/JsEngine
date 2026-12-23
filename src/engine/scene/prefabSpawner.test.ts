import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryFileSource, MemoryPlatform} from "../testing/memoryPlatform";
import {sceneOf, sceneText} from "../testing/sceneDocuments";
import {commandBufferOf, Component, World} from "../core";
import type {Entity} from "../core";
import {NULL_ENTITY} from "../core/entity";
import {Vec, Vec3} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {Sprite} from "../rendering/2d/sprite";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "../rendering/2d/spritePatternFile";
import {componentSchema, structFields} from "./componentSchemaBuilder";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import type {FieldTypeDefinition} from "./fieldSchema";
import {PrefabAsset} from "./prefabAsset";
import {PrefabInstance} from "./prefabInstance";
import {prefabSpawnerOf} from "./prefabSpawner";
import type {PrefabSourcePathReceiver, PrefabSpawner} from "./prefabSpawner";
import type {SpawnedPrefab} from "./prefabTemplate";
import {platformSceneAssetLoader} from "./sceneAssets";
import type {SceneAssetLoader} from "./sceneAssets";
import type {SceneEntityRecord, SceneFieldValues} from "./sceneDocument";

const PREFAB_PATH = "prefabs/thing.prefab.json";
const INNER_PATH = "prefabs/inner.prefab.json";
const PATTERN_PATH = "sprites/thing.pattern.json";
const ROOT_XYZ = [1, 2, 3];
const OTHER_XYZ = [4, 5, 6];
const ROOT_ROWS = ["#.", ".#"];
const PALETTE = [{char: "#", rgb: "#ff8000"}];
const EDITED = 42;
const MISSING_ID = 99;
const SHARED_ORIGIN = Vec3.alloc();

class Marker {
    public label = "unset";
    public weight = 1;
}

const MARKER_FIELDS = structFields<Marker>().string("label").number("weight").build();
const MARKER_OPTIONS = {typeName: "Marker", create: () => new Marker()};

class Tag {
    public constructor(public label = "") {
    }
}

const TAG_TYPE: FieldTypeDefinition<Tag> = {name: "Tag", encode: tag => tag.label, decode: json => new Tag(json as string), defaultValue: () => new Tag()};

class Mover extends Component {
    public static readonly schema = componentSchema(Mover, "Mover")
        .vec3("heading")
        .vec3("target")
        .number("speed")
        .textLines("notes")
        .list("steps", {kind: "number"})
        .struct("marker", MARKER_FIELDS, MARKER_OPTIONS)
        .nullableStruct("spare", MARKER_FIELDS, MARKER_OPTIONS)
        .build();

    public readonly heading = Vec3.alloc();
    public readonly constructedHeading = this.heading;
    public notes: string[] = [];
    public steps: number[] = [];
    public marker = new Marker();
    public spare: Marker | undefined = new Marker();
    public speedWrites = 0;
    private _target = Vec3.alloc();
    public readonly constructedTarget = this._target;
    private _speed = 0;

    public get target(): Vec3 {
        return this._target;
    }

    public set target(value: Vec3) {
        this._target = value;
    }

    public get speed(): number {
        return this._speed;
    }

    public set speed(value: number) {
        this._speed = value;
        this.speedWrites++;
    }
}

class CopiedAim extends Component {
    public static readonly schema = componentSchema(CopiedAim, "CopiedAim").vec3("aim").build();
    public aimWrites = 0;
    private readonly _aim = Vec3.alloc();

    public get aim(): Vec3 {
        return Vec.clone(this._aim);
    }

    public set aim(value: Vec3) {
        Vec.copy(this._aim, value);
        this.aimWrites++;
    }
}

class Anchored extends Component {
    public static readonly schema = componentSchema(Anchored, "Anchored").vec3("origin").build();
    private _origin: Vec3 | undefined = undefined;

    public get origin(): Vec3 {
        return this._origin ?? SHARED_ORIGIN;
    }

    public set origin(value: Vec3) {
        this._origin = value;
    }
}

class Labelled extends Component {
    public tag = new Tag();
}

class Link extends Component {
    public static readonly schema = componentSchema(Link, "Link").entity("target").list("chain", {kind: "entity", nullable: true}).build();
    public target: Entity = NULL_ENTITY;
    public chain: Entity[] = [];
}

class Tether extends Component {
    public static readonly schema = componentSchema(Tether, "Tether").entity("to", {nullable: false}).build();
    public to: Entity = NULL_ENTITY;
}

class Emitter extends Component {
    public static readonly schema = componentSchema(Emitter, "Emitter").prefab("spawns").build();
    public spawns: PrefabAsset | undefined = undefined;
}

class SourceTagged extends Component implements PrefabSourcePathReceiver {
    public static readonly schema = componentSchema(SourceTagged, "SourceTagged").integer("level").build();
    public static readonly receivesPrefabSourcePath = true;
    public level = 1;
    public prefabSourcePath = "";
}

class Untagged extends Component {
    public static readonly schema = componentSchema(Untagged, "Untagged").build();
    public prefabSourcePath = "";
}

interface Setup {
    readonly world: World;
    readonly files: MemoryFileSource;
    readonly registry: ComponentSchemaRegistry;
    readonly loader: SceneAssetLoader;
    readonly spawner: PrefabSpawner;
}

function setup(files: Readonly<Record<string, string>> = {}): Setup {
    const source = new MemoryFileSource(files), platform = new MemoryPlatform({fileSource: source});
    const world = new World({platform}), registry = engineRegistry(), loader = platformSceneAssetLoader(platform);
    registry.registerComponentClasses([Mover, CopiedAim, Anchored, Link, Tether, Emitter, SourceTagged, Untagged]);
    registry.registerFieldType(TAG_TYPE);
    registry.registerGeneratedComponent(Labelled, "Labelled", [{key: "tag", kind: "custom", typeName: TAG_TYPE.name}]);
    return {world, files: source, registry, loader, spawner: prefabSpawnerOf(world, registry, loader)};
}

type Components = Readonly<Record<string, SceneFieldValues>>;

function prefabOf(...entities: readonly Partial<SceneEntityRecord>[]): PrefabAsset {
    return new PrefabAsset(PREFAB_PATH, sceneOf(...entities));
}

function child(name: string, parentId: number, components: Components = {}): Partial<SceneEntityRecord> {
    return {name, components: {Parent: {entity: parentId}, ...components}};
}

function positionOf(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function playback(world: World): void {
    commandBufferOf(world).playback(world.entityManager);
}

function childNamesOf(world: World, parent: Entity): (string | undefined)[] {
    return (world.entityManager.getComponent<Children>(parent, Children)?.children ?? []).map(entity => world.entityManager.nameOf(entity));
}

describe("spawning a prefab", () => {
    test("through a command buffer nothing exists until playback, then the authored values arrive with the caller's changes", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf({name: "thing", components: {LocalPosition: {xyz: ROOT_XYZ}}});
        const changed = spawner.spawn(commandBufferOf(world), prefab), untouched = spawner.spawn(commandBufferOf(world), prefab);
        changed.rootComponent(LocalPosition).x = EDITED;
        expect(world.entityManager.exists(changed.root)).toBe(false);
        playback(world);
        expect(world.entityManager.nameOf(changed.root)).toBe("thing");
        expect([positionOf(world, changed.root), positionOf(world, untouched.root)]).toEqual([[EDITED, 2, 3], ROOT_XYZ]);
    });

    test("lists children in the prefab's sibling order and keeps disabled ones disabled, at once and at playback alike", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf(
            {name: "root"},
            {...child("last", 1), siblingIndex: 2},
            {...child("first", 1), siblingIndex: 0, enabled: false},
            {...child("middle", 1), siblingIndex: 1},
            child("under first", 3),
        );
        const spawns: SpawnedPrefab[] = [spawner.spawn(world.entityManager, prefab), spawner.spawn(commandBufferOf(world), prefab)];
        playback(world);
        for (const {root, entities} of spawns) {
            expect([root, childNamesOf(world, root), childNamesOf(world, entities[2])]).toEqual([entities[0], ["first", "middle", "last"], ["under first"]]);
            expect(entities.map(entity => world.entityManager.isEnabled(entity))).toEqual([true, true, false, true, true]);
        }
    });

    test("points references, also inside lists, at each spawn's own entities, nulls a dangling one and leaves out a required one that resolves to nothing", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf(
            {components: {Link: {target: 2, chain: [1, 2, MISSING_ID, null]}}},
            child("dangling", 1, {Tether: {to: MISSING_ID}}),
            child("tethered", 1, {Tether: {to: 1}}),
        );
        const first = spawner.spawn(commandBufferOf(world), prefab), second = spawner.spawn(commandBufferOf(world), prefab);
        playback(world);
        for (const spawned of [first, second]) {
            const [root, dangling, tethered] = spawned.entities, link = world.entityManager.getComponent<Link>(root, Link)!;
            expect(spawned.rootComponent(Link).target).toBe(dangling);
            expect([link.target, link.chain]).toEqual([dangling, [root, dangling, NULL_ENTITY, NULL_ENTITY]]);
            expect([world.entityManager.hasComponent(dangling, Tether), world.entityManager.getComponent<Tether>(tethered, Tether)!.to]).toEqual([false, root]);
        }
        expect(first.entities.some(entity => second.entities.includes(entity))).toBe(false);
    });

    test("a nested prefab instance keeps its own PrefabInstance data, and spawns share the loaded asset a prefab field names", () => {
        const {world, spawner} = setup({[INNER_PATH]: sceneText({components: {LocalPosition: {xyz: ROOT_XYZ}}})});
        const prefab = prefabOf(
            {components: {Emitter: {spawns: {path: INNER_PATH}}}},
            child("nested", 1, {PrefabInstance: {sourcePath: INNER_PATH, overrides: ["LocalPosition.xyz"]}}),
        );
        const first = spawner.spawn(world.entityManager, prefab), second = spawner.spawn(world.entityManager, prefab);
        const [firstInstance, secondInstance] = [first, second].map(({entities}) => world.entityManager.getComponent<PrefabInstance>(entities[1], PrefabInstance)!);
        expect([firstInstance.sourcePath, firstInstance.overrides]).toEqual([INNER_PATH, ["LocalPosition.xyz"]]);
        expect(firstInstance.overrides).not.toBe(secondInstance.overrides);
        const inner = first.rootComponent(Emitter).spawns!;
        expect(second.rootComponent(Emitter).spawns).toBe(inner);
        expect(positionOf(world, spawner.spawn(world.entityManager, inner).root)).toEqual(ROOT_XYZ);
    });

    test("spawns share the image of an inline pattern, and the one loaded from a pattern file even across prefabs", () => {
        const {world, spawner} = setup({[PATTERN_PATH]: JSON.stringify({format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, rows: ROOT_ROWS, palette: PALETTE})});
        const imageOf = (prefab: PrefabAsset) => spawner.spawn(world.entityManager, prefab).rootComponent(Sprite).image;
        const inline = prefabOf({components: {Sprite: {image: {rows: ROOT_ROWS, palette: PALETTE}}}});
        const fromFile = () => prefabOf({components: {Sprite: {image: {path: PATTERN_PATH}}}});
        const inlineImage = imageOf(inline), fileImage = imageOf(fromFile());
        expect([inlineImage?.pattern?.rows, fileImage?.pattern?.rows, fileImage?.sourcePath]).toEqual([ROOT_ROWS, ROOT_ROWS, PATTERN_PATH]);
        expect(imageOf(inline)).toBe(inlineImage);
        expect(imageOf(fromFile())).toBe(fileImage);
    });

    test("a root component that receives the prefab source path carries it on every spawn; other entities and components keep their own value", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf({components: {SourceTagged: {level: 4}, Untagged: {}}}, child("child", 1, {SourceTagged: {}}));
        for (const spawned of [spawner.spawn(world.entityManager, prefab), spawner.spawn(world.entityManager, prefab)]) {
            const tagged = spawned.rootComponent(SourceTagged);
            expect([tagged.prefabSourcePath, tagged.level, spawned.rootComponent(Untagged).prefabSourcePath]).toEqual([PREFAB_PATH, 4, ""]);
            expect(world.entityManager.getComponent<SourceTagged>(spawned.entities[1], SourceTagged)!.prefabSourcePath).toBe("");
        }
        expect(spawner.templateOf(prefab).rootComponentDefaults(SourceTagged)?.prefabSourcePath).toBe(PREFAB_PATH);
    });

    test("names the prefab when it lacks a component, has no single root, or holds an unknown type or field", () => {
        const {world, spawner} = setup();
        const label = `Prefab "${PREFAB_PATH}"`;
        expect(() => spawner.spawn(world.entityManager, prefabOf({})).rootComponent(Parent)).toThrow(`${label} has no Parent on its root entity`);
        expect(spawner.templateOf(prefabOf({})).rootComponentDefaults(Parent)).toBeUndefined();
        expect(() => spawner.templateOf(prefabOf({}, {}))).toThrow(`${label} needs exactly one root entity; it has 2`);
        expect(() => spawner.templateOf(prefabOf({components: {Missing: {}}}))).toThrow(`${label} entities[0].components.Missing: the component type "Missing" is not registered`);
        expect(() => spawner.templateOf(prefabOf({components: {LocalPosition: {xyz: ROOT_XYZ, w: 1}}}))).toThrow(`${label} entities[0].components.LocalPosition: LocalPosition has no field "w"`);
    });

    test("skips another backend's types and names the keep list for an unknown one", () => {
        const {world, spawner, registry} = setup();
        registry.registerOtherBackendTypeNames(["GpuSurfaceShader"]);
        expect(positionOf(world, spawner.spawn(world.entityManager, prefabOf({components: {LocalPosition: {xyz: ROOT_XYZ}, GpuSurfaceShader: {}}})).root)).toEqual(ROOT_XYZ);
        expect(() => spawner.templateOf(prefabOf({components: {Missing: {}}}))).toThrow(`add "Missing" to "keep" in jsengine.project.json`);
    });
});

describe("the field values of a spawn", () => {
    const moverFields = {heading: [1, 2, 3], target: [4, 5, 6], speed: 7, notes: ["first", "second"], steps: [1, 2, 3], marker: {label: "authored"}, spare: null};

    function expectAuthored(mover: Mover): void {
        expect([Vec.toArray(mover.heading), Vec.toArray(mover.target), mover.speed, mover.notes, mover.steps, mover.spare]).toEqual([[1, 2, 3], [4, 5, 6], 7, ["first", "second"], [1, 2, 3], undefined]);
        expect([mover.marker instanceof Marker, mover.marker.label, mover.marker.weight]).toEqual([true, "authored", 1]);
    }

    test("are its own, so its edits reach neither other spawns nor the root defaults, and a struct keeps its defaults for members the prefab leaves out", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf({components: {Mover: moverFields, Labelled: {tag: "tagged"}}});
        const edited = spawner.spawn(world.entityManager, prefab), mover = edited.rootComponent(Mover);
        const earlier = spawner.spawn(world.entityManager, prefab);
        expectAuthored(mover);
        Vec.set3(mover.heading, EDITED, 0, 0);
        Vec.set3(mover.target, EDITED, 0, 0);
        mover.notes.push("extra");
        mover.steps.push(EDITED);
        mover.marker.label = "edited";
        edited.rootComponent(Labelled).tag.label = "edited";
        const later = spawner.spawn(world.entityManager, prefab), template = spawner.templateOf(prefab);
        for (const other of [earlier, later]) {
            expectAuthored(other.rootComponent(Mover));
            expect(other.rootComponent(Labelled).tag).toEqual(new Tag("tagged"));
        }
        expectAuthored(template.rootComponentDefaults(Mover)! as Mover);
    });

    test("fill the vectors the constructor made and go through each setter once, as an assignment would", () => {
        const {world, spawner} = setup();
        const mover = spawner.spawn(world.entityManager, prefabOf({components: {Mover: moverFields}})).rootComponent(Mover);
        expect([mover.heading === mover.constructedHeading, mover.target === mover.constructedTarget, mover.speedWrites]).toEqual([true, true, 1]);
    });

    test("reach a vector accessor through its setter when its getter returns a copy or a vector every instance shares", () => {
        const {world, spawner} = setup();
        const prefab = prefabOf({components: {CopiedAim: {aim: ROOT_XYZ}, Anchored: {origin: OTHER_XYZ}}});
        const first = spawner.spawn(world.entityManager, prefab), second = spawner.spawn(world.entityManager, prefab);
        expect([Vec.toArray(first.rootComponent(CopiedAim).aim), first.rootComponent(CopiedAim).aimWrites, second.rootComponent(CopiedAim).aimWrites]).toEqual([ROOT_XYZ, 1, 1]);
        expect(Vec.toArray(first.rootComponent(Anchored).origin)).toEqual(OTHER_XYZ);
        expect(first.rootComponent(Anchored).origin).not.toBe(second.rootComponent(Anchored).origin);
        expect(Vec.toArray(SHARED_ORIGIN)).toEqual([0, 0, 0]);
    });
});

describe("prefab reloads", () => {
    const textAt = (xyz: readonly number[]) => sceneText({components: {LocalPosition: {xyz: [...xyz]}}});

    test("reloadPrefab rewrites the loaded PrefabAsset in place under any spelling of its path, so holders spawn the file's new content", () => {
        const {world, spawner, files, loader} = setup({[PREFAB_PATH]: textAt(ROOT_XYZ)});
        const prefab = loader.loadPrefab(PREFAB_PATH), compiled = spawner.templateOf(prefab);
        expect(spawner.templateOf(prefab)).toBe(compiled);
        files.set(PREFAB_PATH, textAt(OTHER_XYZ));
        expect(loader.reloadPrefab(`./${PREFAB_PATH}`)).toBe(true);
        expect(loader.loadPrefab(PREFAB_PATH)).toBe(prefab);
        expect(positionOf(world, spawner.spawn(world.entityManager, prefab).root)).toEqual(OTHER_XYZ);
    });

    test("reloadPrefab leaves a path no prefab was loaded from unloaded, and keeps the loaded document when the file no longer parses", () => {
        const {files, loader} = setup({[PREFAB_PATH]: textAt(ROOT_XYZ)});
        expect([loader.reloadPrefab(PREFAB_PATH), loader.isPrefabLoaded(PREFAB_PATH)]).toEqual([false, false]);
        const prefab = loader.loadPrefab(PREFAB_PATH), document = prefab.document;
        expect(loader.isPrefabLoaded(`./${PREFAB_PATH}`)).toBe(true);
        files.set(PREFAB_PATH, "{}");
        expect(() => loader.reloadPrefab(PREFAB_PATH)).toThrow(`Scene document "${PREFAB_PATH}": `);
        expect(prefab.document).toBe(document);
    });

    test("two assets with the same path each spawn their own document", () => {
        const {world, spawner} = setup();
        const [before, after] = [ROOT_XYZ, OTHER_XYZ].map(xyz => prefabOf({components: {LocalPosition: {xyz}}}));
        expect([before, after, before].map(prefab => positionOf(world, spawner.spawn(world.entityManager, prefab).root))).toEqual([ROOT_XYZ, OTHER_XYZ, ROOT_XYZ]);
    });
});

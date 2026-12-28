import {describe, expect, test} from "../testing/harness";
import {registerBuiltinImageDecoders} from "../assets/image/builtinDecoders";
import {encodePpm} from "../assets/image/ppm";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {sceneOf, sceneText} from "../testing/sceneDocuments";
import {EaseCurve} from "../animation/easeCurve";
import {easeCurveFileJson, easeCurveFileText} from "../animation/easeCurveFile";
import {TweenPositionCurve} from "../animation/tweenPosition";
import {TweenScaleCurve} from "../animation/tweenScale";
import {Component, World} from "../core";
import type {Entity} from "../core";
import {Quaternions} from "../math/quaternions";
import {Vec, Vec3} from "../math/types/vec";
import {Color} from "../rendering/color";
import {RenderBounds} from "../rendering/renderBounds";
import {TextSprite} from "../rendering/textSprite";
import {Sprite} from "../rendering/2d/sprite";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {FaceCulling} from "../rendering/3d/faceCulling";
import {Mesh} from "../rendering/3d/mesh";
import {RenderMesh} from "../rendering/3d/renderMesh";
import {Children} from "../translation/children";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {Parent} from "../translation/parent";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {MESH_ASSET_TYPE_NAME} from "./fieldSchema";
import {NotSaved} from "./notSaved";
import type {FieldSchema, FieldType} from "./fieldSchema";
import {dataAssetDocumentText, newDataAssetDocument} from "./dataAssetDocument";
import {dataAssetsOf} from "./dataAssets";
import {platformSceneAssetLoader} from "./sceneAssets";
import type {SceneAssetLoader} from "./sceneAssets";
import {sceneAssetPaths} from "./sceneAssetReferences";
import type {SceneDocument, SceneFieldValues, SceneJsonValue} from "./sceneDocument";
import {deserializeInto} from "./sceneDeserialization";
import {applySceneInPlace} from "./sceneInPlaceApply";
import {serializeEntities, serializeWorld} from "./sceneSerialization";

const FILE_PATHS: Readonly<Record<string, string>> = {
    mesh: "models/tri.obj",
    spriteImage: "sprites/dot.ppm",
    easeCurve: "curves/hop.curve.json",
    audioClip: "sounds/beep.wav",
    prefab: "prefabs/row.prefab.json",
    spriteAnimation: "anim/coin.spriteanim.json",
    ParticleEffect: "effects/puff.asset.json",
    TileSet: "assets/cave.asset.json",
    fontFile: "fonts/body.woff2",
};
const FILE_CURVE_KEYS = [{time: 0, value: 0, inTangent: 0, outTangent: 2}, {time: 1, value: 1, inTangent: 0, outTangent: 0}];
const INLINE_CURVE_KEYS = [{time: 0, value: 0, inTangent: 0, outTangent: 1.5}, {time: 0.7, value: 1.1, inTangent: 0.25, outTangent: -0.5}];
const INLINE_RGBA = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 9, 8, 7, 255]);
const SETTLE_STEPS = 3;
const ENABLED = true;
const DISABLED = false;
const REGISTRY = engineRegistry();
const EMPTY_LOAD_REPORT = {skippedComponentTypes: [], skippedResourceTypes: [], danglingEntityRefs: [], droppedComponents: [], changedSchemas: []};
const FIRST_VARIANT = 0;
const SECOND_VARIANT = 1;

class GameTag extends Component {
}

function newPlatform(): MemoryPlatform {
    return new MemoryPlatform({files: {
        [FILE_PATHS.mesh]: "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n",
        [FILE_PATHS.spriteImage]: encodePpm(1, 1, new Uint8Array([10, 20, 30, 255])),
        [FILE_PATHS.easeCurve]: easeCurveFileText(easeCurveFileJson(new EaseCurve(FILE_CURVE_KEYS))),
        [FILE_PATHS.audioClip]: new Uint8Array([82, 73, 70, 70]),
        [FILE_PATHS.prefab]: sceneText({}),
        [FILE_PATHS.spriteAnimation]: JSON.stringify({
            format: "jsengine-sprite-animation", version: 1, source: {sheet: FILE_PATHS.spriteImage, frameWidth: 1, frameHeight: 1}, clips: [{name: "spin", frames: [0], frameMs: 100, loop: "Loop"}],
        }),
        [FILE_PATHS.ParticleEffect]: dataAssetDocumentText(newDataAssetDocument("ParticleEffect", {})),
        [FILE_PATHS.TileSet]: dataAssetDocumentText(newDataAssetDocument("TileSet", {})),
    }});
}

function newWorld(platform: MemoryPlatform = newPlatform()): World {
    const world = new World({platform});
    world.getOrCreateSystem(TranslationSystemGroup);
    world.getOrCreateSystem(LocalToWorldSystem);
    return world;
}

function settle(world: World): void {
    for (let i = 0; i < SETTLE_STEPS; i++) world.step();
}

function load(world: World, document: SceneDocument) {
    return deserializeInto(world, REGISTRY, document, {assets: dataAssetsOf(world, REGISTRY).assets});
}

function sampleJson(type: FieldType, variant: number): SceneJsonValue {
    switch (type.kind) {
        case "boolean":
            return variant === SECOND_VARIANT;
        case "number":
            return [0.25, 1.5][variant];
        case "integer":
            return [1, 3][variant];
        case "string":
            return ["first", "second"][variant];
        case "textLines":
            return [["first"], ["second", "line"]][variant];
        case "vec2":
            return [[0.5, 1], [2, 3]][variant];
        case "vec3":
            return [[0.5, 1, 2], [3, 4, 5]][variant];
        case "rotation":
            return [[0, 0, 0.6, 0.8], [0, 1, 0, 0]][variant];
        case "rgb":
            return ["#102030", "#ffb7ce"][variant];
        case "textColor":
            return [{palette: 9}, "#010203"][variant];
        case "enum":
            return type.members[variant % type.members.length].name;
        case "entity":
            return variant + 1;
        case "asset":
            return variant === FIRST_VARIANT ? {path: FILE_PATHS[type.assetType]} : null;
        case "list":
            return [sampleJson(type.element, variant)];
        case "struct":
            return sampleFields(type.fields, variant);
        case "custom":
            throw new Error(`no sample for the custom type ${type.typeName}`);
    }
}

function sampleFields(fields: readonly FieldSchema[], variant: number): SceneFieldValues {
    return Object.fromEntries(fields.map(field => [field.key, sampleJson(field, variant)]));
}

interface Lamps {
    readonly root: Entity;
    readonly child: Entity;
    readonly meshHolder: Entity;
    readonly moon: Entity;
    readonly label: Entity;
    readonly asleep: Entity;
}

function buildLamps(world: World): Lamps {
    const em = world.entityManager;
    const rotation = new LocalRotation();
    rotation.xyzw = Quaternions.eulerToQuat(Vec3.alloc(0.1, 0.2, 0.3));
    const root = em.createEntity("root", [
        new LocalPosition(10, -2, 3), rotation, new LocalScale(2, 3, 4), new LocalToWorld(),
        new TweenPositionCurve(new EaseCurve(FILE_CURVE_KEYS, FILE_PATHS.easeCurve)), new TweenScaleCurve(new EaseCurve(INLINE_CURVE_KEYS)),
    ]);
    const child = em.createEntity("child", [new LocalPosition(1, 2, 3), new LocalToWorld(), new Parent(root), new Sprite(SpriteImage.fromPixels(2, 2, INLINE_RGBA), Color.hex("#123456")), new RenderBounds()]);
    const renderMesh = Object.assign(new RenderMesh(Mesh.fromFile(FILE_PATHS.mesh, world.platform), Color.hex("#00ff7f")), {faceCulling: FaceCulling.None, castsShadows: false});
    const meshHolder = em.createEntity("meshHolder", [renderMesh, new LocalPosition(0, 0, 5), new LocalToWorld()]);
    const moon = em.createEntity("moon", [new LocalPosition(0, 1, 0), new LocalToWorld(), new Parent(meshHolder), new Sprite(SpriteImage.fromFile(FILE_PATHS.spriteImage, world.platform))]);
    const label = em.createEntity("label", [Object.assign(new TextSprite(), {image: ["hi", "there"]})]);
    const asleep = em.createEntity("asleep", [new LocalPosition(7, 7, 7)]);
    em.setEnabledState(asleep, DISABLED);
    return {root, child, meshHolder, moon, label, asleep};
}

function componentsNamed(document: SceneDocument, name: string): {[componentName: string]: SceneFieldValues} {
    return document.entities.find(record => record.name === name)!.components;
}

function positionOf(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function matrixOf(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!.matrix);
}

registerBuiltinImageDecoders();

describe("scene serialization", () => {
    for (const variant of [FIRST_VARIANT, SECOND_VARIANT]) {
        test(`every saved engine component and resource field loads and saves back, sample ${variant}`, () => {
            const document: SceneDocument = {
                ...sceneOf(
                    {name: "first"},
                    {name: "second"},
                    ...REGISTRY.schemas.filter(schema => schema.persistence !== "implied").map(schema => ({name: schema.name, components: {[schema.name]: sampleFields(schema.fields, variant)}})),
                ),
                resources: Object.fromEntries(REGISTRY.resourceSchemas.map(schema => [schema.name, sampleFields(schema.fields, variant)])),
            };
            const world = new World({platform: newPlatform()});
            expect(load(world, document).report).toEqual(EMPTY_LOAD_REPORT);
            const saved = serializeWorld(world, REGISTRY);
            expect(saved.report).toEqual({skippedComponentTypes: [], danglingEntityRefs: [], unsavedAssets: []});
            const sampled = ({entities}: SceneDocument) => entities.map(({name, components}) => ({name, component: components[name!]}));
            expect(sampled(saved.document)).toEqual(sampled(document));
            expect(saved.document.resources).toEqual(document.resources);
        });
    }

    test("a parent's vectors survive the archetype move its arriving child makes, transforms follow, and disabled entities stay disabled", () => {
        const source = newWorld(), target = newWorld(), lamps = buildLamps(source);
        const {entities: [root, child, , , , asleep]} = load(target, serializeWorld(source, REGISTRY).document);
        const em = target.entityManager;
        expect(em.hasComponent(root, Children)).toBe(true);
        expect(positionOf(target, root)).toEqual([10, -2, 3]);
        expect(Vec.toArray(em.getComponent<LocalScale>(root, LocalScale)!.xyz)).toEqual([2, 3, 4]);
        expect([root, asleep].map(entity => em.isEnabled(entity))).toEqual([true, false]);
        target.step();
        settle(source);
        expect([matrixOf(target, root), matrixOf(target, child)]).toEqual([matrixOf(source, lamps.root), matrixOf(source, lamps.child)]);
    });

    test("components are saved in schema order, without implied ones and presenceOnly ones as {}", () => {
        const world = newWorld(), {root} = buildLamps(world);
        settle(world);
        expect(world.entityManager.hasComponent(root, Children)).toBe(true);
        const {document} = serializeWorld(world, REGISTRY);
        expect(Object.keys(componentsNamed(document, "root"))).toEqual(["LocalPosition", "LocalRotation", "LocalScale", "TweenPositionCurve", "TweenScaleCurve", "LocalToWorld"]);
        const child = componentsNamed(document, "child");
        expect(Object.keys(child)).toEqual(["LocalPosition", "Parent", "Sprite", "LocalToWorld", "RenderBounds"]);
        expect([child.LocalToWorld, child.RenderBounds]).toEqual([{}, {}]);
    });

    test("images and curves are saved inline unless they came from a file; meshes are saved by path", () => {
        const world = newWorld();
        buildLamps(world);
        const {document} = serializeWorld(world, REGISTRY);
        expect(componentsNamed(document, "child").Sprite).toEqual({image: {width: 2, height: 2, rgbaBase64: "/wAA/wD/AIAAAP8ACQgH/w=="}, tint: "#123456", opacity: 1});
        expect(componentsNamed(document, "moon").Sprite.image).toEqual({path: FILE_PATHS.spriteImage});
        expect(componentsNamed(document, "meshHolder").RenderMesh).toEqual({mesh: {path: FILE_PATHS.mesh}, color: "#00ff7f", faceCulling: "None", castsShadows: false});
        expect([componentsNamed(document, "root").TweenPositionCurve, componentsNamed(document, "root").TweenScaleCurve]).toEqual([{curve: {path: FILE_PATHS.easeCurve}}, {curve: {keys: INLINE_CURVE_KEYS}}]);
        expect(sceneAssetPaths(document, REGISTRY)).toEqual(["easeCurve", "mesh", "spriteImage"].map(kind => ({kind, path: FILE_PATHS[kind]})));
        const target = newWorld();
        load(target, document);
        expect(serializeWorld(target, REGISTRY).document).toEqual(document);
    });

    test("equal inline sprite patterns decode once per load, every sprite holding one shares that image, and each saves back inline", () => {
        const lamp = {rows: ["#.", ".#"], palette: [{char: "#", rgb: "#4fa3f7"}]}, dot = {rows: ["#"], palette: lamp.palette};
        const world = newWorld();
        const {entities} = load(world, sceneOf(...[lamp, lamp, dot].map(image => ({components: {Sprite: {image}}}))));
        const [first, second, third] = entities.map(entity => world.entityManager.getComponent<Sprite>(entity, Sprite)!.image);
        expect(second).toBe(first);
        expect(third).not.toBe(first);
        expect(serializeWorld(world, REGISTRY).document.entities.map(record => record.components.Sprite.image)).toEqual([lamp, lamp, dot]);
    });

    test("a reference to a destroyed entity saves as null and is reported", () => {
        const world = newWorld(), em = world.entityManager;
        const parent = em.createEntity("parent");
        em.createEntity("orphan", [new Parent(parent)]);
        em.destroyEntity(parent);
        const saved = serializeWorld(world, REGISTRY);
        expect(saved.document.entities).toEqual([{id: 1, name: "orphan", enabled: true, components: {Parent: {entity: null}}}]);
        expect(saved.report.danglingEntityRefs).toEqual(["entities[0].components.Parent.entity"]);
    });

    test("a component whose required reference names nothing is dropped on load, and an id the document lacks is reported as dangling", () => {
        const world = newWorld();
        const {entities, report} = load(world, sceneOf({components: {LocalPosition: {xyz: [1, 2, 3]}, Parent: {entity: null}}}, {components: {Parent: {entity: 42}}}));
        expect([report.danglingEntityRefs, report.droppedComponents]).toEqual([["entities[1].components.Parent.entity"], ["entities[0].components.Parent", "entities[1].components.Parent"]]);
        expect(entities.map(entity => world.entityManager.hasComponent(entity, Parent))).toEqual([false, false]);
        expect(positionOf(world, entities[0])).toEqual([1, 2, 3]);
    });

    test("an entity with NotSaved is left out with everything under it, unless it is itself the one asked for", () => {
        const world = newWorld(), em = world.entityManager;
        const shelf = em.createEntity("shelf"), popup = em.createEntity("popup", [new Parent(shelf), new NotSaved()]), row = em.createEntity("row", [new Parent(popup)]);
        em.createEntity("book", [new Parent(shelf)]);
        const book = {name: "book", components: {Parent: {entity: 1}}};
        expect(serializeWorld(world, REGISTRY).document).toEqual(sceneOf({name: "shelf"}, book));
        expect(serializeEntities(world, REGISTRY, [shelf]).entities.map(entity => em.nameOf(entity))).toEqual(["shelf", "book"]);
        expect(serializeEntities(world, REGISTRY, [popup]).entities).toEqual([popup, row]);
    });

    test("unregistered component types are skipped and reported on save", () => {
        const world = newWorld(), em = world.entityManager;
        em.createEntity("tagged", [new LocalPosition(1, 1, 1), new GameTag()]);
        em.createEntity("alsoTagged", [new GameTag()]);
        em.createEntity();
        const saved = serializeWorld(world, REGISTRY);
        expect(saved.document).toEqual(sceneOf({name: "tagged", components: {LocalPosition: {xyz: [1, 1, 1]}}}, {name: "alsoTagged"}, {name: null}));
        expect(saved.report.skippedComponentTypes).toEqual([{typeName: "GameTag", entityCount: 2}]);
    });

    test("unknown component types, bad values and unknown fields throw naming the path before touching the world; types can be skipped and reported", () => {
        const good = {components: {LocalPosition: {xyz: [1, 2, 3]}}}, unknownType = sceneOf(good, {components: {Mystery: {power: 9}, LocalPosition: {xyz: [2, 2, 2]}}});
        const world = newWorld();
        const refused: readonly (readonly [document: SceneDocument, message: string])[] = [
            [unknownType, `entities[1].components.Mystery: the component type "Mystery" is not registered: register its schema, or, if only code names it, add "Mystery" to "keep" in jsengine.project.json`],
            [sceneOf(good, {components: {Camera: {nearPlaneDistance: "near"}}}), "Scene field entities[1].components.Camera.nearPlaneDistance: expected a number"],
            [sceneOf(good, {components: {LocalPosition: {xyz: [1, 2, 3], w: 1}}}), `entities[1].components.LocalPosition: LocalPosition has no field "w"`],
        ];
        for (const [document, message] of refused) expect(() => load(world, document)).toThrow(message);
        expect(world.enabledEntityCount).toBe(0);
        const {entities, report} = deserializeInto(world, REGISTRY, unknownType, {unknownComponentTypes: "skip"});
        expect(report.skippedComponentTypes).toEqual([{typeName: "Mystery", entityCount: 1}]);
        expect(positionOf(world, entities[1])).toEqual([2, 2, 2]);
    });

    test("another backend's types are skipped silently", () => {
        const registry = engineRegistry(), world = newWorld();
        registry.registerOtherBackendTypeNames(["CellAspectRatio"]);
        const {entities, report} = deserializeInto(world, registry, sceneOf({components: {LocalPosition: {xyz: [1, 2, 3]}, CellAspectRatio: {}}}));
        expect([report, positionOf(world, entities[0])]).toEqual([EMPTY_LOAD_REPORT, [1, 2, 3]]);
    });
});

describe("applySceneInPlace", () => {
    test("restores values, re-adds removed components, destroys extra entities and recreates destroyed ones", () => {
        const world = newWorld(), em = world.entityManager, lamps = buildLamps(world);
        settle(world);
        const snapshot = serializeWorld(world, REGISTRY), moonMatrix = matrixOf(world, lamps.moon);

        em.getComponent<LocalPosition>(lamps.root, LocalPosition)!.xyz = Vec3.alloc(0, 0, 0);
        em.getComponent<TextSprite>(lamps.label, TextSprite)!.image = ["changed"];
        em.removeComponent(lamps.child, Sprite);
        em.addComponent(lamps.child, new GameTag());
        em.addComponent(lamps.label, new LocalPosition(4, 4, 4));
        const bullet = em.createEntity("bullet", [new LocalPosition(), new LocalToWorld(), new Parent(lamps.root)]);
        em.setEnabledState(lamps.asleep, ENABLED);
        em.setEnabledState(lamps.label, DISABLED);
        settle(world);
        expect(em.getComponent<Children>(lamps.root, Children)!.has(bullet)).toBe(true);
        em.destroyEntity(lamps.meshHolder);

        const result = applySceneInPlace(world, REGISTRY, snapshot, {assets: platformSceneAssetLoader(world.platform)});
        expect(result.report).toEqual(EMPTY_LOAD_REPORT);
        const recreated = result.entities[2];
        expect(recreated).not.toBe(lamps.meshHolder);
        expect(result.entities).toEqual([lamps.root, lamps.child, recreated, lamps.moon, lamps.label, lamps.asleep]);
        expect([em.exists(bullet), em.getComponent<Children>(lamps.root, Children)!.children, em.hasComponent(lamps.child, GameTag)]).toEqual([false, [lamps.child], true]);

        settle(world);
        expect(em.getComponent<Children>(recreated, Children)!.children).toEqual([lamps.moon]);
        expect(matrixOf(world, lamps.moon)).toEqual(moonMatrix);
        const restored = serializeWorld(world, REGISTRY).document, meshHolderId = 6;
        expect(restored.entities.map(record => record.name)).toEqual(["root", "child", "moon", "label", "asleep", "meshHolder"]);
        for (const {name, enabled, components} of snapshot.document.entities) {
            const record = restored.entities.find(candidate => candidate.name === name)!;
            expect([record.enabled, record.components]).toEqual([enabled, name === "moon" ? {...components, Parent: {entity: meshHolderId}} : components]);
        }
    });

    test("leaves unchanged components unwritten", () => {
        const world = newWorld(), em = world.entityManager, lamps = buildLamps(world);
        const mesh = em.getComponent<RenderMesh>(lamps.meshHolder, RenderMesh)!.mesh, image = em.getComponent<Sprite>(lamps.child, Sprite)!.image;
        const loader = platformSceneAssetLoader(world.platform);
        let meshLoads = 0;
        const assets: SceneAssetLoader = {...loader, loadCached<A>(kind: string, path: string, loadAsset: () => A): A {
            if (kind === MESH_ASSET_TYPE_NAME) meshLoads++;
            return loader.loadCached(kind, path, loadAsset);
        }};
        applySceneInPlace(world, REGISTRY, serializeWorld(world, REGISTRY), {assets});
        expect([meshLoads, em.getComponent<RenderMesh>(lamps.meshHolder, RenderMesh)!.mesh === mesh, em.getComponent<Sprite>(lamps.child, Sprite)!.image === image]).toEqual([0, true, true]);
    });

    test("needs one live entity per document entity", () => {
        const world = newWorld();
        expect(() => applySceneInPlace(world, REGISTRY, {document: sceneOf(), entities: [world.entityManager.createEntity()]})).toThrow("the snapshot lists 1 entities for 0 document entities");
    });
});

describe("chosen record ids", () => {
    const CHOSEN_IDS = [7, 3, 12];

    function chosenFor(entities: readonly Entity[]): {readonly recordIdsOf: (inOrder: readonly Entity[]) => number[]} {
        return {recordIdsOf: inOrder => inOrder.map(entity => CHOSEN_IDS[entities.indexOf(entity)])};
    }

    test("each record takes its chosen id and every reference is written with it, also for a subtree", () => {
        const world = newWorld();
        const {entities} = load(world, sceneOf({name: "root"}, {name: "child", components: {Parent: {entity: 1}}}, {name: "pointing", components: {UiListRow: {list: 2}}}));
        const {document} = serializeWorld(world, REGISTRY, chosenFor(entities));
        expect(document.entities.map(record => [record.id, record.name, record.components])).toEqual([[7, "root", {}], [3, "child", {Parent: {entity: 7}}], [12, "pointing", {UiListRow: {list: 3}}]]);
        expect(serializeEntities(world, REGISTRY, [entities[0]], chosenFor(entities)).document.entities).toEqual(document.entities.slice(0, 2));

        const target = newWorld();
        const loaded = load(target, document);
        expect(serializeWorld(target, REGISTRY, chosenFor(loaded.entities)).document).toEqual(document);
    });

    test("ids that repeat, are not whole numbers above zero, or do not match the entity count are refused", () => {
        const world = newWorld();
        for (const name of ["a", "b", "c"]) world.entityManager.createEntity(name);
        const saveWith = (...ids: number[]) => () => serializeWorld(world, REGISTRY, {recordIdsOf: () => ids});
        expect(saveWith(4, 4, 5)).toThrow("were both given the record id 4");
        expect(saveWith(0, 1, 2)).toThrow("was given the record id 0");
        expect(saveWith(1.5, 2, 3)).toThrow("was given the record id 1.5");
        expect(saveWith(1, 2)).toThrow("2 record ids were chosen for 3 entities");
    });
});

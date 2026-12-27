import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {errorFrames} from "../../../engine/debugging/errorStack";
import {BeforeTranslationSystemGroup, Component, FrameLoopSettings, NULL_ENTITY, System, SystemGroup, World} from "../../../engine/core";
import type {Entity, SystemCtor} from "../../../engine/core";
import {intervalPacing} from "../../../engine/platform";
import {Children} from "../../../engine/translation/children";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {LocalToWorld} from "../../../engine/translation/localToWorld";
import {Parent, ParentTransform} from "../../../engine/translation/parent";
import {InterpolatedTransform} from "../../../engine/translation/interpolatedTransform";
import {Color} from "../../../engine/rendering/color";
import {RenderingSystemGroup} from "../../../engine/rendering/renderingSystemGroup";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {Vec} from "../../../engine/math/types/vec";
import type {SceneJsonValue} from "../../../engine/scene";
import {encodeBase64} from "../../../engine/scene/base64";
import {EDITOR_MESSAGE_TYPE} from "../../editorProtocol";
import {isEditorEventMessage} from "../../editorProtocolGuards";
import type {EditorMode, EditorRequest, EditorServiceState} from "../../editorProtocol";
import {subtreeOf} from "../hierarchyEditing";
import {
    ask,
    byName,
    childrenOf,
    disposeEditorWorlds,
    editorWorld,
    failureOf,
    fieldsOf,
    FRAME_INTERVAL_MS,
    framesPass,
    GameplayCounterSystem,
    SETTLE_FRAMES,
    sleep,
    SPRITE_PATH,
    SwitchedOffGameplaySystem,
    waitUntil,
} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";
import {MS_PER_SECOND} from "../../../engine/math/units";

const PLAY_RUNS = 3;
const COUNTED_STEPS = 5;
const SLOW_TICK_RATE = 30;
const FAST_RENDER_RATE = 120;
const CHANGED_RENDER_RATE = 60;
const CATCH_UP_LIMIT = 2;
const FRAMES_PER_TICK = FAST_RENDER_RATE / SLOW_TICK_RATE;
const STALL_MS = 200;
const STALLED_TICKS = STALL_MS * SLOW_TICK_RATE / MS_PER_SECOND;
const INLINE_SPRITE_WIDTH = 2;
const INLINE_SPRITE_HEIGHT = 3;
const GREEN_RGB = Color.hex("#00ff00");
const DISABLED = false;
const THROWING_WORLD_SOURCE = "entityInspection.ts:";
const PAGE_CLIENT_SOURCE = "editorClient.ts:";
const MOVER_STEP_X = 10;
const PLAYED_TICKS = 3;
const RESTORED_X = 0;
const PAINTED_X = 4;
const X_AXIS = 0;
const CANVAS_NAME = "canvas";

class UnregisteredTag extends Component {
}

class StepMoverSystem extends System {
    private readonly movers = this.createEntityQuery([InterpolatedTransform, LocalPosition]);

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public onUpdate(): void {
        this.movers.stream({write: {position: LocalPosition}}).consume(row => {
            row.position.x = row.position.x + MOVER_STEP_X;
        });
    }
}

class PresentedMoverProbe extends System {
    public readonly xs: number[] = [];
    private readonly movers = this.createEntityQuery([InterpolatedTransform, LocalToWorld]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    public onUpdate(): void {
        this.movers.stream({read: {localToWorld: LocalToWorld}}).consume(row => {
            this.xs.push(Vec.x(row.localToWorld.position));
        });
    }

    public lastX(): number | undefined {
        return this.xs[this.xs.length - 1];
    }
}

class UnlistedRootSystem extends System {
    public runs = 0;

    public onUpdate(): void {
        this.runs++;
    }
}

class ListedGameplayGroup extends SystemGroup {
}

class NestedGameplaySystem extends System {
    public runs = 0;

    protected override systemGroup() {
        return ListedGameplayGroup;
    }

    public onUpdate(): void {
        this.runs++;
    }
}

class PaintOnceSystem extends System {
    private painted = false;
    private readonly canvases = this.createEntityQuery([LocalPosition]);

    public onUpdate(): void {
        if (this.painted) return;
        this.painted = true;
        this.canvases.stream({write: {position: LocalPosition}}).consume(row => {
            row.position.x = PAINTED_X;
        });
    }
}

const RECREATED_ON_STOP: readonly SystemCtor<System>[] = [PaintOnceSystem, ListedGameplayGroup];

afterEach(disposeEditorWorlds);

function serviceState(mode: EditorMode, gameplayTicks: number): EditorServiceState {
    return {mode, gameplayTicks, worldStoppedError: null};
}

function canvasWorld(systemsRecreatedOnStop: readonly SystemCtor<System>[]): Harnessed {
    return editorWorld(world => {
        world.getOrCreateSystem(PaintOnceSystem);
        world.getOrCreateSystem(NestedGameplaySystem);
        world.entityManager.createEntity(CANVAS_NAME, [new LocalPosition(RESTORED_X, 0, 0), new LocalToWorld()]);
    }, {gameplaySystems: [PaintOnceSystem, ListedGameplayGroup], systemsRecreatedOnStop});
}

async function canvasX(harnessed: Harnessed): Promise<unknown> {
    const canvas = byName((await ask(harnessed, {op: "listEntities"})).entities, CANVAS_NAME)!;
    const xyz = fieldsOf(await ask(harnessed, {op: "getEntity", entity: canvas.entity}), "LocalPosition")?.xyz as readonly number[] | undefined;
    return xyz?.[X_AXIS];
}

async function canvasXAfterPlaying(harnessed: Harnessed): Promise<unknown> {
    await ask(harnessed, {op: "setMode", mode: "play"});
    expect(await framesPass(harnessed)).toBe(true);
    return canvasX(harnessed);
}

describe("EditorWorldService requests", () => {
    test("getTickStats counts the ticks the service ran and the time they took", async () => {
        const harnessed = editorWorld();
        const first = await ask(harnessed, {op: "getTickStats"});
        expect(await framesPass(harnessed)).toBe(true);
        const later = await ask(harnessed, {op: "getTickStats"});
        expect(later.ticks - first.ticks).toBeGreaterThan(SETTLE_FRAMES - 1);
        expect(later.tickMsTotal >= first.tickMsTotal).toBe(true);
        expect(later.timeMs).toBeGreaterThan(first.timeMs);
    });

    test("getTickStats counts the world's scene entities like listEntities does, leaving out editor-only ones", async () => {
        const harnessed = editorWorld();
        const [stats, listed] = [await ask(harnessed, {op: "getTickStats"}), await ask(harnessed, {op: "listEntities"})];
        expect(stats.entityCount).toBe(listed.entities.length);
    });

    test("getTickStats also reports the gameplay ticks, which grow while playing and stay 0 while editing", async () => {
        const harnessed = editorWorld();
        expect(await framesPass(harnessed)).toBe(true);
        const editing = await ask(harnessed, {op: "getTickStats"});
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await framesPass(harnessed)).toBe(true);
        const playing = await ask(harnessed, {op: "getTickStats"});
        expect([editing.gameplayTicks, playing.gameplayTicks > 0]).toEqual([0, true]);
    });

    test("describeSchemas lists every registered type with its persistence, field kinds, nullability, enum names and category", async () => {
        const harnessed = editorWorld();
        const {components} = await ask(harnessed, {op: "describeSchemas"});
        const described = (typeName: string) => components.find(component => component.typeName === typeName);
        expect(described("LocalPosition")).toEqual({typeName: "LocalPosition", persistence: "fields", fields: [{key: "xyz", kind: "vec3"}], inferred: false, category: "Transform"});
        expect(described("Parent")).toEqual({typeName: "Parent", persistence: "fields", fields: [{key: "entity", kind: "entity", nullable: false}], inferred: false, category: "Transform"});
        expect(described("RenderMesh")?.fields.find(field => field.key === "faceCulling"))
            .toEqual({key: "faceCulling", kind: "enum", enumNames: ["BackFaces", "FrontFaces", "None"]});
        expect(described("TextSprite")?.fields.find(field => field.key === "transparentChar")).toEqual({key: "transparentChar", kind: "string", nullable: true});
        expect(described("LocalToWorld")).toEqual({typeName: "LocalToWorld", persistence: "presenceOnly", fields: [], inferred: false, category: "Transform"});
        expect(described("Children")?.persistence).toBe("implied");
    });

    test("listEntities reports creation order, names, enabled state, live parents and registered then unregistered component names", async () => {
        const harnessed = editorWorld(world => {
            const root = world.entityManager.createEntity("root", [new LocalPosition(), new LocalToWorld()]);
            world.entityManager.createEntity("child", [new LocalPosition(), new LocalToWorld(), new Parent(root), new UnregisteredTag()]);
            const hidden = world.entityManager.createEntity(undefined, [new LocalPosition()]);
            world.entityManager.setEnabledState(hidden, DISABLED);
        });
        const {entities} = await ask(harnessed, {op: "listEntities"});
        expect(entities.map(entity => entity.name)).toEqual(["root", "child", null]);
        const [root, child, hidden] = entities;
        expect(root.parent).toBe(null);
        expect(child.parent).toBe(root.entity);
        expect(child.componentTypeNames).toEqual(["LocalPosition", "Parent", "LocalToWorld", "ParentTransform", "UnregisteredTag"]);
        expect(root.componentTypeNames).toEqual(["LocalPosition", "LocalToWorld", "Children"]);
        expect([root.enabled, child.enabled, hidden.enabled]).toEqual([true, true, false]);
    });

    test("getEntity encodes registered fields, summarises inline sprite images and lists unregistered components as inferred", async () => {
        let entity = NULL_ENTITY;
        const harnessed = editorWorld(world => {
            const sprite = new Sprite(SpriteImage.solid(INLINE_SPRITE_WIDTH, INLINE_SPRITE_HEIGHT, GREEN_RGB), GREEN_RGB);
            entity = world.entityManager.createEntity("dot", [new LocalPosition(1, 2, 3), sprite, new LocalToWorld(), new UnregisteredTag()]);
        });
        const details = await ask(harnessed, {op: "getEntity", entity});
        expect([details.entity, details.name, details.enabled, details.parent]).toEqual([entity, "dot", true, null]);
        expect(details.components.map(component => [component.typeName, component.inspectable, component.inferred]))
            .toEqual([
                ["LocalPosition", true, false],
                ["Sprite", true, false],
                ["LocalToWorld", false, false],
                ["RenderBounds", false, false],
                ["WorldSpaceRenderBounds", false, false],
                ["UnregisteredTag", true, true],
            ]);
        expect(fieldsOf(details, "LocalPosition")).toEqual({xyz: [1, 2, 3]});
        expect(fieldsOf(details, "Sprite")).toEqual({image: {inline: {width: INLINE_SPRITE_WIDTH, height: INLINE_SPRITE_HEIGHT}}, tint: "#00ff00", opacity: 1});
        expect(fieldsOf(details, "UnregisteredTag")).toEqual({});
        expect(await failureOf(ask(harnessed, {op: "getEntity", entity: NULL_ENTITY}))).toBe('Editor request "getEntity" failed: No entity 0 in this world');
    });

    test("getField returns an inline sprite image in full, which setField takes back after a path replaced it", async () => {
        let entity = NULL_ENTITY;
        const harnessed = editorWorld(world => {
            const sprite = new Sprite(SpriteImage.solid(INLINE_SPRITE_WIDTH, INLINE_SPRITE_HEIGHT, GREEN_RGB), GREEN_RGB);
            entity = world.entityManager.createEntity("dot", [new LocalPosition(), sprite, new LocalToWorld()]);
        });
        const {value} = await ask(harnessed, {op: "getField", entity, typeName: "Sprite", key: "image"});
        const greenPixel = [0, 255, 0, 255];
        const rgba = new Uint8Array(Array.from({length: INLINE_SPRITE_WIDTH * INLINE_SPRITE_HEIGHT}, () => greenPixel).flat());
        expect(value).toEqual({width: INLINE_SPRITE_WIDTH, height: INLINE_SPRITE_HEIGHT, rgbaBase64: encodeBase64(rgba)});
        await ask(harnessed, {op: "setField", entity, typeName: "Sprite", key: "image", value: {path: SPRITE_PATH}});
        expect(await ask(harnessed, {op: "getField", entity, typeName: "Sprite", key: "image"})).toEqual({value: {path: SPRITE_PATH}});
        expect(await ask(harnessed, {op: "setField", entity, typeName: "Sprite", key: "image", value})).toEqual({value: {inline: {width: INLINE_SPRITE_WIDTH, height: INLINE_SPRITE_HEIGHT}}});
        expect(await failureOf(ask(harnessed, {op: "getField", entity, typeName: "Sprite", key: "missing"}))).toBe('Editor request "getField" failed: Sprite has no field "missing"');
    });

    test("a failed request reaches the page with the stack of the world code that threw", async () => {
        const harnessed = editorWorld();
        let failure: unknown;
        try {
            await ask(harnessed, {op: "getEntity", entity: NULL_ENTITY});
        } catch (error) {
            failure = error;
        }
        const frames = failure instanceof Error ? errorFrames(failure) ?? "" : "";
        expect(frames.includes(THROWING_WORLD_SOURCE)).toBe(true);
        expect(frames.includes(PAGE_CLIENT_SOURCE)).toBe(false);
    });

    test("setField decodes through the codec, assigns through the tracked component, and the next edit ticks propagate it", async () => {
        let entity = NULL_ENTITY;
        const harnessed = editorWorld(world => {
            entity = world.entityManager.createEntity("dot", [new LocalPosition(), new LocalToWorld(), new Sprite(SpriteImage.solid(1, 1, GREEN_RGB))]);
        });
        expect(await ask(harnessed, {op: "setField", entity, typeName: "LocalPosition", key: "xyz", value: [4, 5, "Infinity"]}))
            .toEqual({value: [4, 5, "Infinity"]});
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity}), "LocalPosition")).toEqual({xyz: [4, 5, "Infinity"]});
        const localToWorld = harnessed.world.entityManager.getComponent<LocalToWorld>(entity, LocalToWorld)!;
        expect(await waitUntil(() => Vec.x(localToWorld.position) === 4)).toBe(true);
        expect(await ask(harnessed, {op: "setField", entity, typeName: "Sprite", key: "tint", value: "#123456"})).toEqual({value: "#123456"});
        expect(await ask(harnessed, {op: "setField", entity, typeName: "Sprite", key: "image", value: {path: SPRITE_PATH}})).toEqual({value: {path: SPRITE_PATH}});
        expect(harnessed.preloaded).toEqual([[SPRITE_PATH]]);

        const failure = (typeName: string, key: string, value: SceneJsonValue) =>
            failureOf(ask(harnessed, {op: "setField", entity, typeName, key, value}));
        expect(await failure("Nope", "xyz", [0, 0, 0])).toBe('Editor request "setField" failed: No component type named "Nope" is registered');
        expect(await failure("LocalPosition", "x", 0)).toBe('Editor request "setField" failed: LocalPosition has no field "x"');
        expect(await failure("LocalPosition", "xyz", [0, 0])).toBe('Editor request "setField" failed: Scene field LocalPosition.xyz: expected an array of 3 numbers, got [0,0]');
        expect(await failure("LocalToWorld", "matrix", [])).toBe('Editor request "setField" failed: LocalToWorld is presenceOnly: the editor only adds, removes and edits components saved with their fields');
        expect(await failure("Camera", "nearPlaneDistance", 1)).toBe(`Editor request "setField" failed: Entity ${entity} has no Camera`);
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity}), "LocalPosition")).toEqual({xyz: [4, 5, "Infinity"]});
    });

    test("setField on Parent re-parents, keeps both Children lists in step and refuses a cycle or null", async () => {
        const handles: Entity[] = [];
        const harnessed = editorWorld(world => {
            const first = world.entityManager.createEntity("first", [new LocalPosition(), new LocalToWorld()]);
            const second = world.entityManager.createEntity("second", [new LocalPosition(), new LocalToWorld()]);
            const child = world.entityManager.createEntity("child", [new LocalPosition(), new LocalToWorld(), new Parent(first)]);
            world.entityManager.getComponent<Children>(first, Children)!.addChild(child);
            handles.push(first, second, child);
        });
        const [first, second, child] = handles;
        expect(await ask(harnessed, {op: "setField", entity: child, typeName: "Parent", key: "entity", value: second})).toEqual({value: second});
        expect(childrenOf(harnessed.world, first)).toEqual([]);
        expect(childrenOf(harnessed.world, second)).toEqual([child]);
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.world.entityManager.getComponent<Parent>(child, Parent)!.entity).toBe(second);

        expect(await failureOf(ask(harnessed, {op: "setField", entity: second, typeName: "Parent", key: "entity", value: child})))
            .toBe(`Editor request "setField" failed: Entity ${second} has no Parent`);
        expect(await failureOf(ask(harnessed, {op: "setField", entity: child, typeName: "Parent", key: "entity", value: child})))
            .toBe(`Editor request "setField" failed: Entity ${child} is entity ${child} or one of its descendants, so it cannot become its parent`);
        expect(await failureOf(ask(harnessed, {op: "setField", entity: child, typeName: "Parent", key: "entity", value: null})))
            .toBe('Editor request "setField" failed: Parent.entity cannot be null; remove the Parent component instead');
        expect(await failureOf(ask(harnessed, {op: "setField", entity: child, typeName: "Parent", key: "entity", value: 999})))
            .toBe('Editor request "setField" failed: Parent.entity names no entity of this world');
    });

    test("addComponent and removeComponent take registered fields types only; Parent needs its entity and removing it unparents", async () => {
        const handles: Entity[] = [];
        const harnessed = editorWorld(world => {
            handles.push(world.entityManager.createEntity("root", [new LocalPosition(), new LocalToWorld()]));
            handles.push(world.entityManager.createEntity("loose", [new LocalPosition(), new LocalToWorld()]));
        });
        const [root, loose] = handles;
        const added = await ask(harnessed, {op: "addComponent", entity: loose, typeName: "Camera", values: {farPlaneDistance: 50}});
        expect(fieldsOf(added, "Camera")?.farPlaneDistance).toBe(50);
        const fails = (request: EditorRequest) => failureOf(ask(harnessed, request));
        expect(await fails({op: "addComponent", entity: loose, typeName: "Camera"})).toBe(`Editor request "addComponent" failed: Entity ${loose} already has Camera`);
        expect(await fails({op: "addComponent", entity: loose, typeName: "Children"})).toBe('Editor request "addComponent" failed: Children is implied: the editor only adds, removes and edits components saved with their fields');
        expect(await fails({op: "addComponent", entity: loose, typeName: "Sprite", values: {colour: "#000000"}})).toBe('Editor request "addComponent" failed: Sprite has no field "colour"');
        expect(await fails({op: "addComponent", entity: loose, typeName: "Parent"})).toBe('Editor request "addComponent" failed: Parent needs "entity" set to an entity in its values');
        expect(await fails({op: "addComponent", entity: loose, typeName: "Parent", values: {entity: loose}}))
            .toBe(`Editor request "addComponent" failed: Entity ${loose} is entity ${loose} or one of its descendants, so it cannot become its parent`);
        expect(harnessed.world.entityManager.hasComponent(loose, ParentTransform)).toBe(false);

        const parented = await ask(harnessed, {op: "addComponent", entity: loose, typeName: "Parent", values: {entity: root}});
        expect(parented.parent).toBe(root);
        expect(childrenOf(harnessed.world, root)).toEqual([loose]);
        expect(harnessed.world.entityManager.hasComponent(loose, ParentTransform)).toBe(true);

        const unparented = await ask(harnessed, {op: "removeComponent", entity: loose, typeName: "Parent"});
        expect(unparented.parent).toBe(null);
        expect(unparented.components.map(component => component.typeName)).toEqual(["LocalPosition", "Camera", "LocalToWorld", "ScreenSize"]);
        expect(childrenOf(harnessed.world, root)).toEqual([]);
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.world.entityManager.hasComponent(loose, Parent)).toBe(false);

        expect(await fails({op: "removeComponent", entity: loose, typeName: "LocalToWorld"})).toBe('Editor request "removeComponent" failed: LocalToWorld is presenceOnly: the editor only adds, removes and edits components saved with their fields');
        expect(await fails({op: "removeComponent", entity: loose, typeName: "Sprite"})).toBe(`Editor request "removeComponent" failed: Entity ${loose} has no Sprite`);
    });

    test("createEntity makes LocalPosition and LocalToWorld, plus a Parent already listed in the parent's Children", async () => {
        const harnessed = editorWorld();
        const parent = await ask(harnessed, {op: "createEntity", name: "parent"});
        expect(parent.components.map(component => component.typeName)).toEqual(["LocalPosition", "LocalToWorld"]);
        const child = await ask(harnessed, {op: "createEntity", name: "child", parent: parent.entity});
        expect(child.parent).toBe(parent.entity);
        expect(child.components.map(component => component.typeName)).toEqual(["LocalPosition", "Parent", "LocalToWorld", "ParentTransform"]);
        expect(childrenOf(harnessed.world, parent.entity)).toEqual([child.entity]);
        const unnamed = await ask(harnessed, {op: "createEntity"});
        expect(unnamed.name).toBe(null);
        expect(await failureOf(ask(harnessed, {op: "createEntity", parent: 12345 as Entity}))).toBe('Editor request "createEntity" failed: No entity 12345 in this world');
    });

    test("createEntity with initial components decodes them over the defaults, or creates nothing when one is invalid", async () => {
        const harnessed = editorWorld();
        const camera = await ask(harnessed, {op: "createEntity", name: "Camera", components: {LocalPosition: {xyz: [0, 0, -10]}, Camera: {farPlaneDistance: 50}}});
        expect(camera.components.map(component => component.typeName).sort()).toEqual(["Camera", "LocalPosition", "LocalToWorld", "ScreenSize"]);
        expect(fieldsOf(camera, "LocalPosition")).toEqual({xyz: [0, 0, -10]});
        expect(fieldsOf(camera, "Camera")).toEqual({nearPlaneDistance: 0.1, farPlaneDistance: 50});
        const before = (await ask(harnessed, {op: "listEntities"})).entities.length;
        expect(await failureOf(ask(harnessed, {op: "createEntity", components: {Camera: {}, Missing: {}}}))).toBe('Editor request "createEntity" failed: No component type named "Missing" is registered');
        expect(await failureOf(ask(harnessed, {op: "createEntity", components: {Camera: {focus: 1}}}))).toBe('Editor request "createEntity" failed: Camera has no field "focus"');
        expect((await ask(harnessed, {op: "listEntities"})).entities.length).toBe(before);
    });

    test("destroyEntity destroys the descendants found through Children and Parent and unlinks the root from its parent", async () => {
        const handles: Entity[] = [];
        const harnessed = editorWorld(world => {
            const entityManager = world.entityManager;
            const top = entityManager.createEntity("top", [new LocalPosition(), new LocalToWorld()]);
            const middle = entityManager.createEntity("middle", [new LocalPosition(), new LocalToWorld(), new Parent(top)]);
            entityManager.getComponent<Children>(top, Children)!.addChild(middle);
            const listed = entityManager.createEntity("listed", [new LocalPosition(), new LocalToWorld(), new Parent(middle)]);
            entityManager.getComponent<Children>(middle, Children)!.addChild(listed);
            const unlisted = entityManager.createEntity("unlisted", [new LocalPosition(), new LocalToWorld(), new Parent(listed)]);
            handles.push(top, middle, listed, unlisted);
        });
        const [top, middle, listed, unlisted] = handles;
        const {destroyed} = await ask(harnessed, {op: "destroyEntity", entity: middle});
        expect(destroyed).toEqual([middle, listed, unlisted]);
        expect(childrenOf(harnessed.world, top)).toEqual([]);
        expect((await ask(harnessed, {op: "listEntities"})).entities.map(entity => entity.name)).toEqual(["top"]);
        expect(await framesPass(harnessed)).toBe(true);
        expect(await failureOf(ask(harnessed, {op: "destroyEntity", entity: middle}))).toBe(`Editor request "destroyEntity" failed: No entity ${middle} in this world`);
    });

    test("setEnabled toggles one entity", async () => {
        let entity = NULL_ENTITY;
        const harnessed = editorWorld(world => {
            entity = world.entityManager.createEntity("lamp", [new LocalPosition()]);
        });
        expect((await ask(harnessed, {op: "setEnabled", entity, enabled: false})).enabled).toBe(false);
        expect(harnessed.world.entityManager.isEnabled(entity)).toBe(false);
        expect((await ask(harnessed, {op: "setEnabled", entity, enabled: true})).enabled).toBe(true);
    });

    test("saveScene returns the scene text and report; loadScene preloads the asset paths, replaces every entity and keeps the values", async () => {
        const harnessed = editorWorld(world => {
            const image = SpriteImage.fromFile(SPRITE_PATH, world.platform);
            const root = world.entityManager.createEntity("root", [new LocalPosition(1, 2, 3), new LocalToWorld(), new Sprite(image, GREEN_RGB)]);
            world.entityManager.createEntity("child", [new LocalPosition(), new LocalToWorld(), new Parent(root), new UnregisteredTag()]);
            const hidden = world.entityManager.createEntity("hidden", [new LocalPosition()]);
            world.entityManager.setEnabledState(hidden, DISABLED);
        });
        const before = await ask(harnessed, {op: "listEntities"});
        const saved = await ask(harnessed, {op: "saveScene"});
        expect(saved.report.skippedComponentTypes).toEqual([{typeName: "UnregisteredTag", entityCount: 1}]);
        expect(JSON.parse(saved.sceneText).entities.length).toBe(before.entities.length);

        const loaded = await ask(harnessed, {op: "loadScene", sceneText: saved.sceneText});
        expect(loaded.entityCount).toBe(before.entities.length);
        expect(loaded.report.droppedComponents).toEqual([]);
        expect(harnessed.preloaded).toEqual([[SPRITE_PATH]]);
        const after = await ask(harnessed, {op: "listEntities"});
        expect(after.entities.map(entity => [entity.name, entity.enabled])).toEqual(before.entities.map(entity => [entity.name, entity.enabled]));
        expect(after.entities.some(entity => before.entities.some(old => old.entity === entity.entity))).toBe(false);
        expect(byName(after.entities, "child")?.parent).toBe(byName(after.entities, "root")?.entity);
        expect((await ask(harnessed, {op: "saveScene"})).sceneText).toBe(saved.sceneText);

        expect(await failureOf(ask(harnessed, {op: "loadScene", sceneText: "{\"format\": \"something else\"}"})))
            .toBe('Editor request "loadScene" failed: Scene document: format must be "jsengine-scene", got "something else"');
        expect((await ask(harnessed, {op: "listEntities"})).entities.length).toBe(before.entities.length);
    });

    test("requests are answered in arrival order even while one waits for assets", async () => {
        const harnessed = editorWorld(world => {
            world.entityManager.createEntity("dot", [new LocalPosition(), new Sprite(SpriteImage.fromFile(SPRITE_PATH, world.platform))]);
        });
        const sceneText = (await ask(harnessed, {op: "saveScene"})).sceneText;
        const created = ask(harnessed, {op: "createEntity", name: "early"});
        const loading = ask(harnessed, {op: "loadScene", sceneText});
        const listing = ask(harnessed, {op: "listEntities"});
        await created;
        await loading;
        expect((await listing).entities.map(entity => entity.name)).toEqual(["dot"]);
    });

    test("a response that cannot be posted becomes an error response, and the queue survives when even that fails", async () => {
        const harnessed = editorWorld();
        harnessed.toPage.failingResponses = 1;
        expect(await failureOf(ask(harnessed, {op: "listEntities"})))
            .toBe('Editor request "listEntities" failed: The result could not be sent: DataCloneError: simulated');
        harnessed.toPage.failingResponses = 2;
        const lost = ask(harnessed, {op: "listEntities"}).catch((error: Error) => error.name);
        expect((await ask(harnessed, {op: "setMode", mode: "edit"})).mode).toBe("edit");
        harnessed.client.close();
        expect(await lost).toBe("EditorClientClosedError");
    });

    test("a malformed editor request gets an error response and other messages are ignored", async () => {
        const harnessed = editorWorld();
        const answers: unknown[] = [];
        harnessed.toPage.listen(event => {
            if (!isEditorEventMessage(event.data)) answers.push(event.data);
        });
        harnessed.toWorld.deliver({type: EDITOR_MESSAGE_TYPE, requestId: 99, request: {op: "explode"}});
        harnessed.toWorld.deliver({type: "init", surface: {kind: "pixels", widthPx: 1, heightPx: 1}});
        harnessed.toWorld.deliver({type: EDITOR_MESSAGE_TYPE, requestId: 100, ok: true, result: {}});
        expect(await waitUntil(() => answers.length > 0)).toBe(true);
        await sleep(SETTLE_FRAMES * FRAME_INTERVAL_MS);
        expect(answers).toEqual([{type: EDITOR_MESSAGE_TYPE, requestId: 99, ok: false, error: "Malformed editor request"}]);
    });
});

describe("EditorWorldService modes", () => {
    test("edit never runs gameplay systems, play does, paused does not, step runs them exactly once, and earlier enabled states return", async () => {
        const harnessed = editorWorld();
        const {counter, switchedOff, service} = harnessed;
        expect(service.mode).toBe("edit");
        expect(await framesPass(harnessed)).toBe(true);
        expect(counter.runs).toBe(0);
        expect([counter.enabled, switchedOff.enabled]).toEqual([false, false]);

        expect(await ask(harnessed, {op: "setMode", mode: "play"})).toEqual(serviceState("play", 0));
        expect(counter.enabled).toBe(true);
        expect(switchedOff.enabled).toBe(false);
        expect(await waitUntil(() => counter.runs >= PLAY_RUNS)).toBe(true);
        expect(switchedOff.runs).toBe(0);
        expect(service.gameplayTicks).toBeGreaterThan(0);

        const paused = await ask(harnessed, {op: "setMode", mode: "paused"});
        expect(paused.mode).toBe("paused");
        expect(paused.gameplayTicks).toBe(counter.runs);
        const runsWhenPaused = counter.runs;
        expect(await framesPass(harnessed)).toBe(true);
        expect(counter.runs).toBe(runsWhenPaused);

        const stepped = await ask(harnessed, {op: "step"});
        expect(stepped).toEqual(serviceState("paused", paused.gameplayTicks + 1));
        expect(counter.runs).toBe(runsWhenPaused + 1);
        expect(await framesPass(harnessed)).toBe(true);
        expect(counter.runs).toBe(runsWhenPaused + 1);

        expect(await ask(harnessed, {op: "setMode", mode: "edit"})).toEqual(serviceState("edit", 0));
        expect(await framesPass(harnessed)).toBe(true);
        expect(counter.runs).toBe(runsWhenPaused + 1);

        const fromEdit = await ask(harnessed, {op: "step"});
        expect(fromEdit).toEqual(serviceState("paused", 1));
        expect(counter.runs).toBe(runsWhenPaused + 2);

        expect(await ask(harnessed, {op: "setMode", mode: "play"})).toEqual(serviceState("play", 1));
        await ask(harnessed, {op: "setMode", mode: "edit"});
        service.detach();
        expect([counter.enabled, switchedOff.enabled]).toEqual([true, false]);
    });

    test("step with a count runs that many gameplay ticks in one answer and stays paused", async () => {
        const harnessed = editorWorld();
        const {counter} = harnessed;
        expect(await ask(harnessed, {op: "step", count: COUNTED_STEPS})).toEqual(serviceState("paused", COUNTED_STEPS));
        expect(counter.runs).toBe(COUNTED_STEPS);
        expect(await framesPass(harnessed)).toBe(true);
        expect(counter.runs).toBe(COUNTED_STEPS);
        expect(await ask(harnessed, {op: "step", count: COUNTED_STEPS})).toEqual(serviceState("paused", 2 * COUNTED_STEPS));
        expect(harnessed.events.filter(event => event.kind === "modeChanged").length).toBe(2);
    });

    test("every mode runs on the engine frame loop, which follows FrameLoopSettings: render pacing, tick rate, catch-up limit and live edits", async () => {
        const harnessed = editorWorld(world => {
            const settings = new FrameLoopSettings();
            settings.simulationTickRate = SLOW_TICK_RATE;
            settings.renderRate = FAST_RENDER_RATE;
            settings.maxCatchUpTicks = CATCH_UP_LIMIT;
            world.resources.insert(settings);
            world.renderers.add("gpu");
        }, {drivenFrames: false});
        const {counter, probe, scheduler, world} = harnessed;
        const renderIntervalMs = MS_PER_SECOND / FAST_RENDER_RATE;
        const tickDeltaMs = MS_PER_SECOND / SLOW_TICK_RATE;
        const runFramesOfOneTick = (): void => {
            for (let frame = 0; frame < FRAMES_PER_TICK; frame++) harnessed.frameAfter(renderIntervalMs);
        };
        expect(scheduler.pacing).toEqual(intervalPacing(renderIntervalMs));

        runFramesOfOneTick();
        expect([world.time.tickCount, probe.frames, counter.runs]).toEqual([1, FRAMES_PER_TICK, 0]);

        await ask(harnessed, {op: "setMode", mode: "play"});
        runFramesOfOneTick();
        expect([world.time.tickCount, probe.frames, counter.runs]).toEqual([2, 2 * FRAMES_PER_TICK, 1]);
        expect(world.time.tickDeltaTimeMs).toBeCloseTo(tickDeltaMs);

        expect(STALLED_TICKS).toBeGreaterThan(CATCH_UP_LIMIT);
        harnessed.frameAfter(STALL_MS);
        expect(counter.runs).toBe(1 + CATCH_UP_LIMIT);

        await ask(harnessed, {op: "setMode", mode: "paused"});
        runFramesOfOneTick();
        expect(counter.runs).toBe(1 + CATCH_UP_LIMIT);
        await ask(harnessed, {op: "step"});
        expect(counter.runs).toBe(2 + CATCH_UP_LIMIT);
        expect(world.time.tickDeltaTimeMs).toBeCloseTo(tickDeltaMs);

        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "setResourceField", typeName: "FrameLoopSettings", key: "renderRate", value: CHANGED_RENDER_RATE});
        harnessed.frameAfter(renderIntervalMs);
        expect(scheduler.pacing).toEqual(intervalPacing(MS_PER_SECOND / CHANGED_RENDER_RATE));
    });

    test("only the listed gameplay systems are suspended while editing: an unlisted root system keeps running, a listed group holds its children", async () => {
        const harnessed = editorWorld(world => {
            world.getOrCreateSystem(UnlistedRootSystem);
            world.getOrCreateSystem(NestedGameplaySystem);
        }, {gameplaySystems: [ListedGameplayGroup]});
        const unlisted = harnessed.world.tryGetSystem(UnlistedRootSystem)!;
        const nested = harnessed.world.tryGetSystem(NestedGameplaySystem)!;
        const group = harnessed.world.tryGetSystem(ListedGameplayGroup)!;
        expect(await framesPass(harnessed)).toBe(true);
        expect(unlisted.runs).toBeGreaterThan(0);
        expect([group.enabled, nested.enabled, nested.runs]).toEqual([false, true, 0]);

        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await waitUntil(() => nested.runs >= PLAY_RUNS)).toBe(true);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(group.enabled).toBe(false);
        const runsWhenEditing = nested.runs;
        expect(await framesPass(harnessed)).toBe(true);
        expect(nested.runs).toBe(runsWhenEditing);
    });

    test("stop restores the play snapshot in place: field values, created and destroyed entities", async () => {
        const handles: Entity[] = [];
        const harnessed = editorWorld(world => {
            handles.push(world.entityManager.createEntity("kept", [new LocalPosition(1, 2, 3), new LocalToWorld()]));
            handles.push(world.entityManager.createEntity("doomed", [new LocalPosition(7, 7, 7)]));
        });
        const [kept, doomed] = handles;
        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "setField", entity: kept, typeName: "LocalPosition", key: "xyz", value: [9, 9, 9]});
        await ask(harnessed, {op: "createEntity", name: "extra"});
        await ask(harnessed, {op: "destroyEntity", entity: doomed});
        await ask(harnessed, {op: "setMode", mode: "edit"});

        const {entities} = await ask(harnessed, {op: "listEntities"});
        expect(entities.map(entity => entity.name)).toEqual(["kept", "doomed"]);
        expect(byName(entities, "kept")?.entity).toBe(kept);
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity: kept}), "LocalPosition")).toEqual({xyz: [1, 2, 3]});
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity: byName(entities, "doomed")!.entity}), "LocalPosition")).toEqual({xyz: [7, 7, 7]});
    });

    test("stop snaps interpolated transforms to the restored pose instead of blending back from the last played one", async () => {
        const harnessed = editorWorld(world => {
            world.getOrCreateSystem(StepMoverSystem);
            world.getOrCreateSystem(PresentedMoverProbe);
            world.entityManager.createEntity("mover", [new LocalPosition(RESTORED_X, 0, 0), new LocalToWorld(), new InterpolatedTransform()]);
        }, {drivenFrames: false, gameplaySystems: [StepMoverSystem]});
        const {world} = harnessed;
        const probe = world.tryGetSystem(PresentedMoverProbe)!;
        const runFrameOfOneTick = (): void => harnessed.frameAfter(world.loopTiming.tickDeltaMs);
        runFrameOfOneTick();
        await ask(harnessed, {op: "setMode", mode: "play"});
        for (let tick = 0; tick < PLAYED_TICKS; tick++) runFrameOfOneTick();
        expect(probe.lastX()).toBeGreaterThan(RESTORED_X);

        await ask(harnessed, {op: "setMode", mode: "edit"});
        runFrameOfOneTick();
        expect(probe.lastX()).toBe(RESTORED_X);
    });

    test("loading a scene while playing stops play first and loads into edit mode", async () => {
        const harnessed = editorWorld(world => {
            world.entityManager.createEntity("only", [new LocalPosition()]);
        });
        const sceneText = (await ask(harnessed, {op: "saveScene"})).sceneText;
        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "createEntity", name: "transient"});
        expect((await ask(harnessed, {op: "loadScene", sceneText})).entityCount).toBe(1);
        expect(harnessed.service.mode).toBe("edit");
        expect((await ask(harnessed, {op: "listEntities"})).entities.map(entity => entity.name)).toEqual(["only"]);
        const runs = harnessed.counter.runs;
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.counter.runs).toBe(runs);
    });

    test("stop recreates the listed systems, so state a system keeps in its own fields starts fresh on every play", async () => {
        const harnessed = canvasWorld(RECREATED_ON_STOP);
        const played = harnessed.world.tryGetSystem(PaintOnceSystem);
        expect(await canvasXAfterPlaying(harnessed)).toBe(PAINTED_X);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(await canvasX(harnessed)).toBe(RESTORED_X);
        expect(harnessed.world.tryGetSystem(PaintOnceSystem)).not.toBe(played);
        expect(await canvasXAfterPlaying(harnessed)).toBe(PAINTED_X);
    });

    test("stop keeps the update order and system rows, the gameplay systems left off the list and the gameplay tick count working", async () => {
        const harnessed = canvasWorld(RECREATED_ON_STOP);
        const {counter, service, world} = harnessed;
        const editing = await ask(harnessed, {op: "listSystems"});
        const nested = world.tryGetSystem(NestedGameplaySystem);
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await waitUntil(() => counter.runs >= PLAY_RUNS && service.gameplayTicks >= PLAY_RUNS)).toBe(true);

        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(await ask(harnessed, {op: "listSystems"})).toEqual(editing);
        expect(world.tryGetSystem(NestedGameplaySystem)).not.toBe(nested);
        expect(world.tryGetSystem(GameplayCounterSystem)).toBe(counter);
        expect(service.gameplayTicks).toBe(0);

        const runsWhenStopped = counter.runs;
        await ask(harnessed, {op: "setMode", mode: "play"});
        const recreatedNested = world.tryGetSystem(NestedGameplaySystem)!;
        expect(await waitUntil(() => service.gameplayTicks >= PLAY_RUNS && counter.runs >= runsWhenStopped + PLAY_RUNS && recreatedNested.runs >= PLAY_RUNS)).toBe(true);
    });

    test("a recreated system stays suspended while editing and plays with its default enabled state, even when it was off before", async () => {
        const harnessed = editorWorld(undefined, {systemsRecreatedOnStop: [SwitchedOffGameplaySystem]});
        const {switchedOff, world} = harnessed;
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await framesPass(harnessed)).toBe(true);
        expect(switchedOff.runs).toBe(0);

        await ask(harnessed, {op: "setMode", mode: "edit"});
        const recreated = world.tryGetSystem(SwitchedOffGameplaySystem)!;
        expect(recreated).not.toBe(switchedOff);
        expect(recreated.enabled).toBe(false);
        const row = await ask(harnessed, {op: "getSystem", name: SwitchedOffGameplaySystem.name});
        expect([row.enabled, row.suspendedWhileEditing]).toEqual([true, true]);
        expect(await framesPass(harnessed)).toBe(true);
        expect(recreated.runs).toBe(0);

        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(recreated.enabled).toBe(true);
        expect(await waitUntil(() => recreated.runs >= PLAY_RUNS)).toBe(true);
    });

    test("loading a scene while playing recreates the listed systems too, so the next play starts fresh", async () => {
        const harnessed = canvasWorld(RECREATED_ON_STOP);
        const sceneText = (await ask(harnessed, {op: "saveScene"})).sceneText;
        const played = harnessed.world.tryGetSystem(PaintOnceSystem);
        expect(await canvasXAfterPlaying(harnessed)).toBe(PAINTED_X);

        await ask(harnessed, {op: "loadScene", sceneText});
        expect(harnessed.service.mode).toBe("edit");
        expect(harnessed.world.tryGetSystem(PaintOnceSystem)).not.toBe(played);
        expect(await canvasX(harnessed)).toBe(RESTORED_X);
        expect(await canvasXAfterPlaying(harnessed)).toBe(PAINTED_X);
    });
});

describe("editor entity editing", () => {
    test("subtreeOf finds children and grandchildren as soon as they are parented, before any tick", () => {
        const world = new World({platform: new MemoryPlatform()});
        const entityManager = world.entityManager;
        const root = entityManager.createEntity("root", [new LocalPosition()]);
        const child = entityManager.createEntity("child", [new LocalPosition(), new Parent(root)]);
        const grandchild = entityManager.createEntity("grandchild", [new LocalPosition(), new Parent(child)]);
        expect(childrenOf(world, root)).toEqual([child]);
        expect(subtreeOf(world, root)).toEqual([root, child, grandchild]);
        expect(subtreeOf(world, grandchild)).toEqual([grandchild]);
    });
});

import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import * as animation from "../../../engine/animation";
import {Ease, LoopMode, Tween, TWEEN_POSITION_SYSTEMS, TweenPosition, TweenPositionSystem} from "../../../engine/animation";
import {createSystems} from "../../../engine/core/createSystems";
import {ComponentType} from "../../../engine/core/componentType";
import {NULL_ENTITY, System} from "../../../engine/core";
import type {Entity, SystemCtor, World} from "../../../engine/core";
import {Vec3} from "../../../engine/math/types/vec";
import {ComponentSchemaRegistry, registerEngineComponentSchemas, untrackedComponentOf} from "../../../engine/scene";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {Parent} from "../../../engine/translation/parent";
import {isEditorEventMessage} from "../../editorProtocolGuards";
import type {EditorEvent} from "../../editorProtocol";
import type {EditorSession} from "../../page/editorSession";
import {EditorWorkspace} from "../../page/editorWorkspace";
import type {ProjectFileSystem} from "../../project/projectFileSystem";
import {ask, disposeEditorWorlds, editorWorld, failureOf, fieldsOf, framesPass, waitUntil} from "./editorServiceTestHarness";
import type {EditorWorldOptions, Harnessed} from "./editorServiceTestHarness";
import {NOTHING_TO_PREVIEW_TEXT} from "../tweenPreview";
import {EDIT_DURING_TWEEN_PREVIEW_TEXT} from "../tweenPreviewEffects";
import {TWEEN_SYSTEM_LISTS} from "../tweenPreviewSystems";

const LONG_DURATION_MS = 1000;
const SHORT_DURATION_MS = 100;
const TARGET = 8;
const START_X = 1.5;
const START_Y = 2;
const START_Z = 3;
const BYSTANDER_FROM_X = -4;
const BYSTANDER_TO_X = 40;
const DURATIONS_TO_OUTLAST = 3;
const TWEEN_SYSTEM_LIST_EXPORT = /^TWEEN_\w+_SYSTEMS$/;
const PROJECT_NAME = "Tweens";
const NO_START_SCENE = null;
const LOCAL_POSITION_TYPE = ComponentType.of(LocalPosition);
const TWEEN_POSITION_TYPE = ComponentType.of(TweenPosition);

class PositionProbeSystem extends System {
    public watched: Entity = NULL_ENTITY;
    public readonly xs: number[] = [];

    public onUpdate(): void {
        if (this.watched === NULL_ENTITY) return;
        const position = untrackedComponentOf<LocalPosition>(this.world, this.watched, LOCAL_POSITION_TYPE);
        if (position !== undefined) this.xs.push(position.x);
    }
}

interface TweenSceneSetup {
    readonly createdSystems: readonly SystemCtor<System>[];
    readonly options: EditorWorldOptions;
}

const GATED_TWEEN_SYSTEMS: TweenSceneSetup = {createdSystems: TWEEN_POSITION_SYSTEMS, options: {gameplaySystems: TWEEN_POSITION_SYSTEMS}};
const NO_TWEEN_SYSTEMS: TweenSceneSetup = {createdSystems: [], options: {}};

interface TweenScene {
    readonly harnessed: Harnessed;
    readonly mover: Entity;
    readonly child: Entity;
    readonly bystander: Entity;
    readonly probe: PositionProbeSystem;
}

afterEach(disposeEditorWorlds);

function positionOf(world: World, entity: Entity): number[] {
    const position = untrackedComponentOf<LocalPosition>(world, entity, LOCAL_POSITION_TYPE)!;
    return [position.x, position.y, position.z];
}

function tweenOf(world: World, entity: Entity): TweenPosition | undefined {
    return untrackedComponentOf<TweenPosition>(world, entity, TWEEN_POSITION_TYPE);
}

function tweenScene(loop: LoopMode, durationMs: number, setup: TweenSceneSetup = GATED_TWEEN_SYSTEMS): TweenScene {
    let mover = NULL_ENTITY, child = NULL_ENTITY, bystander = NULL_ENTITY;
    let probe: PositionProbeSystem | undefined;
    const harnessed = editorWorld(world => {
        createSystems(world, setup.createdSystems);
        probe = world.getOrCreateSystem(PositionProbeSystem);
        const entities = world.entityManager;
        mover = entities.createEntity("mover", [new LocalPosition(START_X, START_Y, START_Z)]);
        TweenPosition.start(entities, mover, Vec3.alloc(TARGET, 0, 0), durationMs, {loop, ease: Ease.QuadOut});
        child = entities.createEntity("child", [new LocalPosition(), new Parent(mover)]);
        TweenPosition.start(entities, child, Vec3.alloc(0, TARGET, 0), durationMs, {loop});
        bystander = entities.createEntity("bystander", [new LocalPosition()]);
        TweenPosition.start(entities, bystander, Vec3.alloc(BYSTANDER_TO_X, 0, 0), LONG_DURATION_MS, {from: Vec3.alloc(BYSTANDER_FROM_X, 0, 0)});
    }, setup.options);
    probe!.watched = mover;
    return {harnessed, mover, child, bystander, probe: probe!};
}

function previewEvents(harnessed: Harnessed): boolean[] {
    return harnessed.events.flatMap(event => event.kind === "tweenPreviewChanged" ? [event.previewing] : []);
}

async function previewEnded(harnessed: Harnessed): Promise<boolean> {
    return await waitUntil(() => previewEvents(harnessed).includes(false));
}

async function detailsOf(scene: TweenScene) {
    const {harnessed, mover, child, bystander} = scene;
    return await Promise.all([mover, child, bystander].map(entity => ask(harnessed, {op: "getEntity", entity})));
}

async function tweenFieldsOf(scene: TweenScene) {
    return (await detailsOf(scene)).map(details => [fieldsOf(details, "LocalPosition"), fieldsOf(details, "TweenPosition")]);
}

describe("editor tween preview", () => {
    test("plays the tweens of the selection and its descendants through the gate while every other tween and gameplay holds still", async () => {
        const scene = tweenScene(LoopMode.PingPong, LONG_DURATION_MS);
        const {harnessed, mover, child, bystander} = scene;
        const world = harnessed.world;
        expect(await framesPass(harnessed)).toBe(true);
        expect(positionOf(world, mover)).toEqual([START_X, START_Y, START_Z]);
        const before = await detailsOf(scene);
        const gameplayRuns = harnessed.counter.runs;

        expect(await ask(harnessed, {op: "startTweenPreview", entities: [mover]})).toEqual({previewing: true});
        expect(await waitUntil(() => positionOf(world, mover)[0] > START_X && positionOf(world, child)[1] > 0)).toBe(true);
        expect(await framesPass(harnessed)).toBe(true);
        expect(positionOf(world, bystander)).toEqual([0, 0, 0]);
        expect(harnessed.counter.runs).toBe(gameplayRuns);
        expect(harnessed.service.gameplayTicks).toBe(0);

        expect(await ask(harnessed, {op: "stopTweenPreview"})).toEqual({previewing: false});
        expect(await detailsOf(scene)).toEqual(before);
        expect(previewEvents(harnessed)).toEqual([true, false]);
        expect(await framesPass(harnessed)).toBe(true);
        expect(positionOf(world, mover)).toEqual([START_X, START_Y, START_Z]);
        expect(harnessed.counter.runs).toBe(gameplayRuns);
    });

    test("a Once preview ends by itself after the tick that finished it and restores the exact values it started from", async () => {
        const scene = tweenScene(LoopMode.Once, SHORT_DURATION_MS);
        const {harnessed, mover, probe} = scene;
        const before = await detailsOf(scene);

        await ask(harnessed, {op: "startTweenPreview", entities: [mover]});
        expect(await previewEnded(harnessed)).toBe(true);
        expect(probe.xs.includes(TARGET)).toBe(true);
        expect(await detailsOf(scene)).toEqual(before);
        expect(tweenOf(harnessed.world, mover)?.finished).toBe(false);
        expect(await framesPass(harnessed)).toBe(true);
        expect(positionOf(harnessed.world, mover)).toEqual([START_X, START_Y, START_Z]);
        expect(previewEvents(harnessed)).toEqual([true, false]);
    });

    test("a looping preview keeps playing past its duration until it is stopped, which restores it", async () => {
        const scene = tweenScene(LoopMode.Loop, SHORT_DURATION_MS);
        const {harnessed, mover} = scene;
        const before = await detailsOf(scene);

        await ask(harnessed, {op: "startTweenPreview", entities: [mover]});
        expect(await framesPass(harnessed, Math.ceil(DURATIONS_TO_OUTLAST * SHORT_DURATION_MS / harnessed.world.loopTiming.tickDeltaMs))).toBe(true);
        expect(previewEvents(harnessed)).toEqual([true]);
        expect(tweenOf(harnessed.world, mover)!.elapsedMs).toBeGreaterThan(SHORT_DURATION_MS);

        await ask(harnessed, {op: "stopTweenPreview"});
        expect(await detailsOf(scene)).toEqual(before);
        expect(previewEvents(harnessed)).toEqual([true, false]);
    });

    test("an edit during a preview is refused and the preview plays on; Play ends it and plays from the restored scene", async () => {
        const scene = tweenScene(LoopMode.PingPong, LONG_DURATION_MS);
        const {harnessed, mover} = scene;
        const before = await tweenFieldsOf(scene);
        await ask(harnessed, {op: "startTweenPreview", entities: [mover]});
        expect(await waitUntil(() => positionOf(harnessed.world, mover)[0] > START_X)).toBe(true);

        const edit =ask(harnessed, {op: "setField", entity: mover, typeName: "LocalPosition", key: "xyz", value: [0, 0, 0]});
        expect(await failureOf(edit)).toBe(`Editor request "setField" failed: ${EDIT_DURING_TWEEN_PREVIEW_TEXT}`);
        expect(previewEvents(harnessed)).toEqual([true]);
        const movedX = positionOf(harnessed.world, mover)[0];
        expect(await waitUntil(() => positionOf(harnessed.world, mover)[0] !== movedX)).toBe(true);

        await ask(harnessed, {op: "setMode", mode: "play"});
        const kinds = harnessed.events.map(event => event.kind === "tweenPreviewChanged" ? `preview ${event.previewing}` : event.kind);
        expect(kinds.slice(kinds.indexOf("preview false"))).toEqual(["preview false", "modeChanged"]);
        expect(await framesPass(harnessed)).toBe(true);
        expect(positionOf(harnessed.world, mover)[0]).toBeGreaterThan(START_X);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(await tweenFieldsOf(scene)).toEqual(before);
    });

    test("a preview leaves no undo step and no edited scene behind", async () => {
        const scene = tweenScene(LoopMode.Once, SHORT_DURATION_MS);
        const {harnessed, mover} = scene;
        const workspace = pageOver(harnessed);
        await workspace.loadSchemas();
        workspace.select([mover]);

        await workspace.toggleTweenPreview();
        expect(workspace.tweenPreviewing).toBe(true);
        expect(await waitUntil(() => !workspace.tweenPreviewing)).toBe(true);
        expect(workspace.undo.canUndo).toBe(false);
        expect((await ask(harnessed, {op: "listEntities"})).editedSceneIds).toEqual([]);

        await ask(harnessed, {op: "setField", entity: mover, typeName: "LocalPosition", key: "xyz", value: [0, 0, 0]});
        expect((await ask(harnessed, {op: "listEntities"})).editedSceneIds.length).toBeGreaterThan(0);
    });

    test("the page stops a running preview before undoing, so the undo applies to the restored scene", async () => {
        const scene = tweenScene(LoopMode.PingPong, LONG_DURATION_MS);
        const {harnessed, mover} = scene;
        const workspace = pageOver(harnessed);
        await workspace.loadSchemas();
        await workspace.createEmpty(null);
        expect(workspace.undo.canUndo).toBe(true);
        workspace.select([mover]);
        await workspace.toggleTweenPreview();
        expect(workspace.tweenPreviewing).toBe(true);

        await workspace.undoLast();
        expect(workspace.tweenPreviewing).toBe(false);
        expect(workspace.undo.canUndo).toBe(false);
        expect(positionOf(harnessed.world, mover)).toEqual([START_X, START_Y, START_Z]);
    });

    test("a tween system the project lacks is created for the preview and gated once it ends", async () => {
        const scene = tweenScene(LoopMode.PingPong, LONG_DURATION_MS, NO_TWEEN_SYSTEMS);
        const {harnessed, mover} = scene;
        expect(harnessed.world.tryGetSystem(TweenPositionSystem)).toBe(undefined);

        await ask(harnessed, {op: "startTweenPreview", entities: [mover]});
        expect(await waitUntil(() => positionOf(harnessed.world, mover)[0] > START_X)).toBe(true);
        await ask(harnessed, {op: "stopTweenPreview"});
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.world.tryGetSystem(TweenPositionSystem)?.enabled).toBe(false);
        expect(positionOf(harnessed.world, mover)).toEqual([START_X, START_Y, START_Z]);
    });

    test("a preview starts only while editing, from live entities, with a tween among them or their descendants", async () => {
        const scene = tweenScene(LoopMode.Once, LONG_DURATION_MS);
        const {harnessed, mover} = scene;
        const plain = await ask(harnessed, {op: "createEntity", name: "plain"});
        expect(await failureOf(ask(harnessed, {op: "startTweenPreview", entities: [plain.entity]}))).toBe(`Editor request "startTweenPreview" failed: ${NOTHING_TO_PREVIEW_TEXT}`);
        expect(await failureOf(ask(harnessed, {op: "startTweenPreview", entities: [NULL_ENTITY]}))).toBe('Editor request "startTweenPreview" failed: No entity 0 in this world');
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await failureOf(ask(harnessed, {op: "startTweenPreview", entities: [mover]})))
            .toBe('Editor request "startTweenPreview" failed: Cannot preview tweens while the game runs; stop it first');
        expect(previewEvents(harnessed)).toEqual([]);
    });

    test("every engine tween kind brings its systems into the preview", () => {
        const exported = Object.entries(animation).filter(([name]) => TWEEN_SYSTEM_LIST_EXPORT.test(name));
        const previewedLists: ReadonlySet<unknown> = new Set(TWEEN_SYSTEM_LISTS.values());
        expect(exported.length).toBeGreaterThan(0);
        expect(exported.filter(([, list]) => !previewedLists.has(list)).map(([name]) => name)).toEqual([]);
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const previewedTypes: ReadonlySet<unknown> = new Set(TWEEN_SYSTEM_LISTS.keys());
        const tweenNames = registry.schemas.filter(schema => schema.ctor.prototype instanceof Tween).map(schema => schema.name);
        const previewedNames = registry.schemas.filter(schema => previewedTypes.has(schema.ctor)).map(schema => schema.name);
        expect(tweenNames.length).toBe(TWEEN_SYSTEM_LISTS.size);
        expect(previewedNames).toEqual(tweenNames);
    });
});

function pageDocument(): Document {
    const stored = new Map<string, string>();
    const localStorage = {getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value)};
    return {defaultView: {localStorage}, addEventListener: () => undefined, removeEventListener: () => undefined} as unknown as Document;
}

const pages: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of pages.splice(0)) workspace.stop();
});

function pageOver(harnessed: Harnessed): EditorWorkspace {
    const session: EditorSession = {
        client: harnessed.client,
        events: {
            onEvent: (listener: (event: EditorEvent) => void) => {
                harnessed.toPage.listen(message => {
                    if (isEditorEventMessage(message.data)) listener(message.data.event);
                });
                return () => undefined;
            },
        },
        files: {} as ProjectFileSystem,
        project: {name: PROJECT_NAME, startScene: NO_START_SCENE},
    };
    const workspace = new EditorWorkspace(session, pageDocument());
    pages.push(workspace);
    return workspace;
}

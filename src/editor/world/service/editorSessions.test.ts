import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {commandBufferOf, EntityQuery, Resource, System} from "../../../engine/core";
import type {Entity, SystemCtor} from "../../../engine/core";
import {coopSessionOf, CoopStage, takeCoopEnded} from "../../../engine/coop/coopSession";
import {Ghost} from "../../../engine/network/ghost";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {RenderingSystemGroup} from "../../../engine/rendering/renderingSystemGroup";
import {resourceSchema, SCENE_DOCUMENT_VERSION, SceneInstance} from "../../../engine/scene";
import type {ComponentSchemaRegistry} from "../../../engine/scene";
import type {EditorEvent} from "../../editorProtocol";
import {importSnapshotRequest} from "../../model/hotReload";
import {RELOAD_ENDED_SESSION_TEXT} from "../reloadedCoopSession";
import {ask, byName, disposeEditorWorlds, editorWorld, failureOf, fieldsOf, FRAME_INTERVAL_MS, framesPass, LEVEL_PATH, LEVEL_TEXT, SETTLE_FRAMES, sleep, waitUntil} from "./editorServiceTestHarness";
import type {EditorWorldOptions, Harnessed} from "./editorServiceTestHarness";

const SAVED_WAVE = 4;
const PLAY_WAVE = 6;
const NOT_REPORTED = -1;
const REPEATED_FRAMES = 3;
const ONE_FRAME = 1;
const ONE_FAILURE = 1;
const NO_FAILURES_LEFT = 0;
const FIRST_FAILURE = "first failure";
const SECOND_FAILURE = "second failure";
const RENDER_FAILURE = "render exploded";
const PLAIN_STOP_TEXT = "The world was stopped";

class Scoreboard extends Resource {
    public static readonly schema = resourceSchema(Scoreboard, "Scoreboard").integer("wave").build();
    public wave = 1;
}

class ThrowingSystem extends System {
    public failure: string | undefined;
    public attempts = 0;

    public onUpdate(): void {
        this.attempts++;
        if (this.failure !== undefined) throw new Error(this.failure);
    }
}

class AfterThrowingSystem extends System {
    public runs = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ThrowingSystem];
    }

    public onUpdate(): void {
        this.runs++;
    }
}

class FailingRenderSystem extends System {
    public failuresLeft = NO_FAILURES_LEFT;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    public onUpdate(): void {
        if (this.failuresLeft === NO_FAILURES_LEFT) return;
        this.failuresLeft--;
        throw new Error(RENDER_FAILURE);
    }
}

afterEach(disposeEditorWorlds);

function registerScoreboard(registry: ComponentSchemaRegistry): void {
    registry.registerResourceClass(Scoreboard);
}

function eventsOfKind<K extends EditorEvent["kind"]>(harnessed: Harnessed, kind: K): Extract<EditorEvent, {kind: K}>[] {
    return harnessed.events.filter((event): event is Extract<EditorEvent, {kind: K}> => event.kind === kind);
}

function consoleErrors(harnessed: Harnessed): Extract<EditorEvent, {kind: "console"}>[] {
    return eventsOfKind(harnessed, "console").filter(event => event.level === "error");
}

async function settledConsoleErrorTexts(harnessed: Harnessed): Promise<string[]> {
    await sleep(FRAME_INTERVAL_MS * SETTLE_FRAMES);
    return consoleErrors(harnessed).map(event => event.text);
}

function systemFailureText(message: string): string {
    return `Error: error while running system: ThrowingSystem Error: Error: ${message}`;
}

function runFrames(harnessed: Harnessed, frames: number): void {
    for (let frame = 0; frame < frames; frame++) harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
}

function throwingWorld(options: EditorWorldOptions = {}): {readonly harnessed: Harnessed, readonly throwing: ThrowingSystem, readonly later: AfterThrowingSystem} {
    const harnessed = editorWorld(world => {
        world.getOrCreateSystem(ThrowingSystem).failure = FIRST_FAILURE;
        world.getOrCreateSystem(AfterThrowingSystem);
    }, {...options, debugWorld: true, drivenFrames: false});
    const world = harnessed.world;
    return {harnessed, throwing: world.tryGetSystem(ThrowingSystem)!, later: world.tryGetSystem(AfterThrowingSystem)!};
}

describe("editor events", () => {
    test("console output in the world is forwarded with its level until the service detaches", async () => {
        const harnessed = editorWorld();
        console.warn("hello", {wave: 2});
        console.debug("quiet");
        expect(await waitUntil(() => eventsOfKind(harnessed, "console").length >= 2)).toBe(true);
        const forwarded = eventsOfKind(harnessed, "console").map(event => [event.level, event.text]);
        expect(forwarded).toEqual([["warn", 'hello {"wave":2}'], ["debug", "quiet"]]);
        expect(eventsOfKind(harnessed, "console").every(event => event.timeMs > 0)).toBe(true);
        harnessed.service.detach();
        console.info("after detach");
        await sleep(FRAME_INTERVAL_MS * SETTLE_FRAMES);
        expect(eventsOfKind(harnessed, "console").length).toBe(2);
    });

    test("mode changes are announced", async () => {
        const harnessed = editorWorld();
        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(await waitUntil(() => eventsOfKind(harnessed, "modeChanged").length >= 2)).toBe(true);
        expect(eventsOfKind(harnessed, "modeChanged").map(event => event.mode)).toEqual(["play", "edit"]);
    });
});

describe("editor readiness", () => {
    test("the first frame is reported once, right after it ran, in a world with no camera to draw a frame", async () => {
        let reports = 0;
        let renderTicksAtReport = NOT_REPORTED;
        const harnessed: Harnessed = editorWorld(() => undefined, {
            onFirstFrame: () => {
                reports++;
                renderTicksAtReport = harnessed.probe.frames;
            },
        });
        expect(reports).toBe(0);
        expect(await framesPass(harnessed)).toBe(true);
        expect([reports, renderTicksAtReport]).toEqual([1, 1]);
    });

    test("a first frame that throws is still reported once, with the loop already running again", async () => {
        let reports = 0;
        let runningAtReport = false;
        const harnessed: Harnessed = editorWorld(world => {
            world.getOrCreateSystem(FailingRenderSystem).failuresLeft = ONE_FAILURE;
        }, {
            onFirstFrame: () => {
                reports++;
                runningAtReport = harnessed.scheduler.running;
            },
        });
        expect(await waitUntil(() => reports > 0)).toBe(true);
        expect(runningAtReport).toBe(true);
        expect(await framesPass(harnessed)).toBe(true);
        expect(reports).toBe(1);
    });
});

describe("editor error isolation", () => {
    test("in edit mode a throwing DebugWorld system is reported once with its stack, the systems after it still run, and play and step are accepted", async () => {
        const {harnessed, throwing, later} = throwingWorld();
        const {scheduler, service} = harnessed;
        runFrames(harnessed, REPEATED_FRAMES);

        expect([throwing.attempts, later.runs]).toEqual([REPEATED_FRAMES, REPEATED_FRAMES]);
        expect(await settledConsoleErrorTexts(harnessed)).toEqual([systemFailureText(FIRST_FAILURE)]);
        expect(consoleErrors(harnessed)[0].stack?.split("\n")[0].includes("editorSessions.test.ts:")).toBe(true);
        expect([scheduler.running, service.worldStoppedError, eventsOfKind(harnessed, "worldStopped").length]).toEqual([true, undefined, 0]);

        expect(await ask(harnessed, {op: "setMode", mode: "play"})).toEqual({mode: "play", gameplayTicks: 0, worldStoppedError: null});
        expect(await ask(harnessed, {op: "step"})).toEqual({mode: "paused", gameplayTicks: 1, worldStoppedError: null});
        runFrames(harnessed, REPEATED_FRAMES);
        expect(later.runs).toBe(REPEATED_FRAMES + ONE_FRAME + REPEATED_FRAMES);
        expect((await settledConsoleErrorTexts(harnessed)).length).toBe(1);
    });

    test("in play mode a throwing gameplay system is reported once, the systems after it still run and gameplay keeps ticking through pause and step", async () => {
        const {harnessed, throwing, later} = throwingWorld({gameplaySystems: [ThrowingSystem, AfterThrowingSystem]});
        const {service} = harnessed;
        runFrames(harnessed, ONE_FRAME);
        expect(throwing.attempts).toBe(0);
        await ask(harnessed, {op: "setMode", mode: "play"});
        runFrames(harnessed, REPEATED_FRAMES);

        expect([throwing.attempts, later.runs, service.gameplayTicks, service.mode]).toEqual([REPEATED_FRAMES, REPEATED_FRAMES, REPEATED_FRAMES, "play"]);
        expect(await settledConsoleErrorTexts(harnessed)).toEqual([systemFailureText(FIRST_FAILURE)]);
        expect(eventsOfKind(harnessed, "worldStopped")).toEqual([]);

        expect(await ask(harnessed, {op: "setMode", mode: "paused"})).toEqual({mode: "paused", gameplayTicks: REPEATED_FRAMES, worldStoppedError: null});
        expect(await ask(harnessed, {op: "step"})).toEqual({mode: "paused", gameplayTicks: REPEATED_FRAMES + ONE_FRAME, worldStoppedError: null});
        expect(later.runs).toBe(REPEATED_FRAMES + ONE_FRAME);
        expect((await settledConsoleErrorTexts(harnessed)).length).toBe(1);
    });

    test("a system failing every frame is reported once per message until an update completes, then again when it fails again", async () => {
        const {harnessed, throwing} = throwingWorld();
        runFrames(harnessed, REPEATED_FRAMES);
        throwing.failure = SECOND_FAILURE;
        runFrames(harnessed, REPEATED_FRAMES);
        throwing.failure = FIRST_FAILURE;
        runFrames(harnessed, REPEATED_FRAMES);
        expect(await settledConsoleErrorTexts(harnessed)).toEqual([systemFailureText(FIRST_FAILURE), systemFailureText(SECOND_FAILURE)]);

        throwing.failure = undefined;
        runFrames(harnessed, ONE_FRAME);
        throwing.failure = FIRST_FAILURE;
        runFrames(harnessed, REPEATED_FRAMES);
        expect(await settledConsoleErrorTexts(harnessed)).toEqual([
            systemFailureText(FIRST_FAILURE), systemFailureText(SECOND_FAILURE), systemFailureText(FIRST_FAILURE),
        ]);
    });

    test("an error thrown out of a plain World's frame is reported once while it repeats, and the loop keeps running", async () => {
        const harnessed = editorWorld(world => {
            world.getOrCreateSystem(FailingRenderSystem).failuresLeft = REPEATED_FRAMES;
        }, {drivenFrames: false});
        const {probe, scheduler, service, world} = harnessed;
        runFrames(harnessed, REPEATED_FRAMES);
        expect(await settledConsoleErrorTexts(harnessed)).toEqual([`Editor: a frame failed in edit mode: Error: ${RENDER_FAILURE}`]);
        expect(consoleErrors(harnessed)[0].stack?.split("\n")[0].includes("editorSessions.test.ts:")).toBe(true);
        expect([scheduler.running, service.worldStoppedError, eventsOfKind(harnessed, "worldStopped").length]).toEqual([true, undefined, 0]);

        const framesBefore = probe.frames;
        runFrames(harnessed, REPEATED_FRAMES);
        expect(probe.frames).toBe(framesBefore + REPEATED_FRAMES);
        world.tryGetSystem(FailingRenderSystem)!.failuresLeft = ONE_FAILURE;
        runFrames(harnessed, ONE_FRAME);
        expect((await settledConsoleErrorTexts(harnessed)).length).toBe(2);
        expect((await ask(harnessed, {op: "setMode", mode: "play"})).worldStoppedError).toBe(null);
    });
});

describe("editor robustness", () => {
    test("an explicit world.stop() posts worldStopped and blocks play and step until a scene loads", async () => {
        const harnessed = editorWorld(world => {
            world.entityManager.createEntity("only", [new LocalPosition()]);
        }, {debugWorld: true});
        const sceneText = (await ask(harnessed, {op: "saveScene"})).sceneText;
        harnessed.world.stop();
        expect(await waitUntil(() => eventsOfKind(harnessed, "worldStopped").length > 0)).toBe(true);
        expect(eventsOfKind(harnessed, "worldStopped")).toEqual([{kind: "worldStopped", error: PLAIN_STOP_TEXT}]);
        expect([harnessed.service.worldStoppedError, harnessed.scheduler.running]).toEqual([PLAIN_STOP_TEXT, false]);
        expect((await ask(harnessed, {op: "listEntities"})).entities.map(entity => entity.name)).toEqual(["only"]);
        expect((await ask(harnessed, {op: "saveScene"})).sceneText).toBe(sceneText);

        expect(await failureOf(ask(harnessed, {op: "setMode", mode: "play"})))
            .toBe(`Editor request "setMode" failed: Cannot play: the world stopped (${PLAIN_STOP_TEXT}); load a scene or import a snapshot to reset it`);
        expect((await failureOf(ask(harnessed, {op: "step"}))).startsWith('Editor request "step" failed: Cannot step: the world stopped')).toBe(true);

        await ask(harnessed, {op: "loadScene", sceneText});
        expect([harnessed.service.worldStoppedError, harnessed.scheduler.running]).toEqual([undefined, true]);
        expect((await ask(harnessed, {op: "setMode", mode: "play"})).worldStoppedError).toBe(null);
    });

    test("stopping discards command-buffer work queued during play", async () => {
        const harnessed = editorWorld(() => undefined, {drivenFrames: false});
        await ask(harnessed, {op: "setMode", mode: "play"});
        const buffer = commandBufferOf(harnessed.world);
        const late = buffer.createEntity("late", [new LocalPosition()]);
        expect(buffer.isEmpty).toBe(false);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(buffer.isEmpty).toBe(true);
        expect(harnessed.world.entityManager.exists(late)).toBe(false);
        harnessed.world.step();
        expect((await ask(harnessed, {op: "listEntities"})).entities.map(entity => entity.name)).toEqual([]);
    });
});

describe("editor snapshots", () => {
    test("an edit-mode snapshot moves the scene and its registered resources into another world", async () => {
        const source = editorWorld(world => {
            world.entityManager.createEntity("kept", [new LocalPosition(1, 2, 3)]);
            world.resources.getOrCreate(Scoreboard).wave = SAVED_WAVE;
        }, {register: registerScoreboard});
        const exported = await ask(source, {op: "exportSnapshot"});
        expect([exported.mode, exported.gameplayTicks, exported.editSnapshotText]).toEqual(["edit", 0, undefined]);
        expect(exported.entities.length).toBe(1);

        const target = editorWorld(world => {
            world.entityManager.createEntity("replaced", [new LocalPosition()]);
        }, {register: registerScoreboard});
        const imported = await ask(target, {op: "importSnapshot", documentText: exported.documentText, mode: "edit"});
        expect(imported.entities.length).toBe(1);
        const listed = (await ask(target, {op: "listEntities"})).entities;
        expect(listed.map(entity => entity.name)).toEqual(["kept"]);
        expect(listed[0].entity).toBe(imported.entities[0]);
        expect(target.world.resources.get(Scoreboard).wave).toBe(SAVED_WAVE);
    });

    test("a play-mode snapshot keeps playing after import and stop restores the edit snapshot onto the imported handles", async () => {
        const source = editorWorld(world => {
            world.entityManager.createEntity("mover", [new LocalPosition(1, 1, 1)]);
            world.entityManager.createEntity("spawnedLater", [new LocalPosition()]);
            world.resources.getOrCreate(Scoreboard).wave = SAVED_WAVE;
        }, {register: registerScoreboard});
        const moverHandle = byName((await ask(source, {op: "listEntities"})).entities, "mover")!.entity;
        await ask(source, {op: "setMode", mode: "play"});
        await ask(source, {op: "setField", entity: moverHandle, typeName: "LocalPosition", key: "xyz", value: [9, 9, 9]});
        source.world.resources.get(Scoreboard).wave = PLAY_WAVE;
        await ask(source, {op: "createEntity", name: "fromPlay"});
        const exported = await ask(source, {op: "exportSnapshot"});
        expect(exported.mode).toBe("play");
        expect(exported.editSnapshotRecords).toEqual([0, 1]);

        const target = editorWorld(() => undefined, {register: registerScoreboard});
        const imported = await ask(target, {
            op: "importSnapshot",
            documentText: exported.documentText,
            editSnapshotText: exported.editSnapshotText,
            editSnapshotRecords: exported.editSnapshotRecords,
            mode: "play",
            gameplayTicks: exported.gameplayTicks,
        });
        expect(target.service.mode).toBe("play");
        expect(target.service.gameplayTicks >= exported.gameplayTicks).toBe(true);
        const importedMover = imported.entities[0];
        expect(fieldsOf(await ask(target, {op: "getEntity", entity: importedMover}), "LocalPosition")).toEqual({xyz: [9, 9, 9]});
        expect(target.world.resources.get(Scoreboard).wave).toBe(PLAY_WAVE);

        await ask(target, {op: "setMode", mode: "edit"});
        const restored = (await ask(target, {op: "listEntities"})).entities;
        expect(restored.map(entity => entity.name)).toEqual(["mover", "spawnedLater"]);
        expect(byName(restored, "mover")?.entity).toBe(importedMover);
        expect(fieldsOf(await ask(target, {op: "getEntity", entity: importedMover}), "LocalPosition")).toEqual({xyz: [1, 1, 1]});
        expect(target.world.resources.get(Scoreboard).wave).toBe(SAVED_WAVE);
    });

    test("an entity the running game keeps outside every scene stays outside after an import", async () => {
        const source = editorWorld(), target = editorWorld();
        await ask(source, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(source, {op: "setMode", mode: "play"});
        source.world.entityManager.createEntity("Kept", [new LocalPosition()]);
        const {entities} = await ask(target, importSnapshotRequest(await ask(source, {op: "exportSnapshot"}))), {entityManager} = target.world;
        const namesInScene = entities.filter(entity => entityManager.hasComponent(entity, SceneInstance)).map(entity => entityManager.nameOf(entity));
        expect([entities.length, namesInScene]).toEqual([3, ["Level"]]);
    });

    test("a co-op session a reload ends is told to the game once and loses its ghosts, and a game played alone is told nothing", async () => {
        for (const stage of [CoopStage.Connected, CoopStage.Idle]) {
            const source = editorWorld(), target = editorWorld();
            coopSessionOf(source.world).stage = stage;
            await ask(source, {op: "setMode", mode: "play"});
            source.world.entityManager.createEntity("Tank", [new LocalPosition(), new Ghost()]);
            await ask(target, importSnapshotRequest(await ask(source, {op: "exportSnapshot"})));
            await framesPass(target, SETTLE_FRAMES);
            const wasOnline = stage === CoopStage.Connected;
            expect([coopSessionOf(target.world).notice?.message, takeCoopEnded(target.world), takeCoopEnded(target.world)]).toEqual([wasOnline ? RELOAD_ENDED_SESSION_TEXT : undefined, wasOnline, false]);
            expect(new EntityQuery(target.world, [Ghost]).entityCountIncludingDisabled()).toBe(wasOnline ? 0 : 1);
        }
    });

    test("importing reports schema changes and skips unknown types instead of failing", async () => {
        const target = editorWorld();
        const documentText = JSON.stringify({
            format: "jsengine-scene",
            version: SCENE_DOCUMENT_VERSION,
            entities: [{id: 1, name: "old", enabled: true, components: {LocalPosition: {xyz: [1, 2, 3], retired: true}, Gone: {}}}],
            resources: {Vanished: {count: 1}},
        });
        const imported = await ask(target, {op: "importSnapshot", documentText, mode: "edit"});
        expect(imported.report.changedSchemas).toEqual([{typeName: "LocalPosition", addedKeys: [], removedKeys: ["retired"]}]);
        expect(imported.report.skippedComponentTypes).toEqual([{typeName: "Gone", entityCount: 1}]);
        expect(imported.report.skippedResourceTypes).toEqual(["Vanished"]);
        expect(fieldsOf(await ask(target, {op: "getEntity", entity: imported.entities[0] as Entity}), "LocalPosition")).toEqual({xyz: [1, 2, 3]});
    });

    test("describeSchemas lists registered resources", async () => {
        const harnessed = editorWorld(() => undefined, {register: registerScoreboard});
        const resources = (await ask(harnessed, {op: "describeSchemas"})).resources;
        expect(resources.map(resource => resource.typeName)).toEqual([
            "ParticleEffect", "TileSet", "PhysicsSettings", "GamepadSettings", "GamepadLayouts", "TouchControls", "UiDisplaySettings", "UiScreenFit", "FrameLoopSettings", "MeshRenderSettings", "ActiveScene", "InputMap", "AudioMixer", "NetworkSettings", "PlayerSettings", "ItemKinds", "Scoreboard",
        ]);
        expect(resources.find(resource => resource.typeName === "InputMap")?.fields.map(field => [field.key, field.kind])).toEqual([["actions", "list"]]);
        expect(resources.find(resource => resource.typeName === "GamepadLayouts")?.fields.map(field => [field.key, field.kind])).toEqual([["layouts", "list"]]);
        expect(resources.find(resource => resource.typeName === "TouchControls")?.fields.map(field => [field.key, field.kind])).toEqual([
            ["visibility", "enum"], ["leftStick", "boolean"], ["leftStickStyle", "enum"], ["rightStick", "boolean"], ["leftStickLabel", "string"], ["rightStickLabel", "string"],
            ["buttons", "list"], ["opacity", "number"],
            ["gyroMode", "enum"], ["gyroFullTiltDegrees", "number"], ["gyroDeadzoneDegrees", "number"], ["gyroXDirection", "enum"], ["gyroYDirection", "enum"],
            ["placement", "enum"], ["reservedCssPx", "number"]
        ]);
        expect(resources.find(resource => resource.typeName === "AudioMixer")?.fields.map(field => [field.key, field.kind])).toEqual([["volume", "number"], ["muted", "boolean"], ["buses", "list"]]);
        expect(resources.find(resource => resource.typeName === "FrameLoopSettings")?.fields.map(field => [field.key, field.kind])).toEqual([
            ["simulationTickRate", "number"], ["renderRate", "number"], ["matchDisplay", "boolean"], ["cpuRenderRateLimit", "number"], ["maxCatchUpTicks", "integer"],
        ]);
        const fieldListed = new Set(["ParticleEffect", "TileSet", "InputMap", "GamepadLayouts", "TouchControls", "AudioMixer", "NetworkSettings", "PlayerSettings", "ItemKinds", "FrameLoopSettings"]);
        expect(resources.filter(resource => !fieldListed.has(resource.typeName))).toEqual([
            {typeName: "PhysicsSettings", category: "Physics", fields: [
                {key: "ignoreZ", kind: "boolean"}, {key: "gravityUnitsPerSecondSquared", kind: "vec3"}, {key: "solverSubsteps", kind: "integer", options: {min: 1}},
                {key: "contactHertz", kind: "number", options: {min: 0}}, {key: "contactDampingRatio", kind: "number", options: {min: 0}},
                {key: "contactSlopUnits", kind: "number", options: {min: 0}}, {key: "maxContactPushUnitsPerSecond", kind: "number", options: {min: 0}},
                {key: "restitutionThresholdUnitsPerSecond", kind: "number", options: {min: 0}}, {key: "sleepingEnabled", kind: "boolean"},
                {key: "sleepBelowUnitsPerSecond", kind: "number", options: {min: 0}}, {key: "sleepBelowRadiansPerSecond", kind: "number", options: {min: 0}},
                {key: "secondsToSleep", kind: "number", options: {min: 0}},
            ]},
            {typeName: "GamepadSettings", category: "Settings", fields: [
                {key: "stickDeadzone", kind: "number", options: {min: 0, max: 1}}, {key: "triggerDeadzone", kind: "number", options: {min: 0, max: 1}},
                {key: "stickRepeatDelayMs", kind: "number", options: {min: 0}}, {key: "stickRepeatIntervalMs", kind: "number", options: {min: 1}},
                {key: "pollIntervalMs", kind: "number", options: {min: 4}},
            ]},
            {typeName: "UiDisplaySettings", category: "UI", fields: [{key: "scale", kind: "number"}, {key: "glyphSource", kind: "enum", enumNames: ["pixelFont", "host"]}]},
            {typeName: "UiScreenFit", category: "UI", fields: [
                {key: "referenceColumns", kind: "number", options: {min: 1}}, {key: "referenceRows", kind: "number", options: {min: 1}}, {key: "scaleStep", kind: "number", options: {min: 0.05}},
                {key: "minLayoutColumns", kind: "number", options: {min: 1}}, {key: "minLayoutRows", kind: "number", options: {min: 1}},
            ]},
            {typeName: "MeshRenderSettings", category: "Settings", fields: [{key: "textures", kind: "boolean"}, {key: "lod", kind: "boolean"}, {key: "lodBias", kind: "number"}]},
            {typeName: "ActiveScene", category: "Scene", fields:[{key: "sceneId", kind: "integer"}, {key: "path", kind: "string", nullable: true}]},
            {typeName: "Scoreboard", fields: [{key: "wave", kind: "integer"}]},
        ]);
    });
});

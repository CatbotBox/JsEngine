import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {sceneOf} from "../../../engine/testing/sceneDocuments";
import {createSystems} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {PARTICLE_SPRITE_SYSTEMS, PARTICLE_SYSTEMS, ParticleEffect, ParticleEmitter, ParticleLayer, ParticleRange, particlesOf, ParticleSystem} from "../../../engine/particles";
import type {Particles} from "../../../engine/particles";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {sceneDocumentText} from "../../../engine/scene";
import type {SceneJsonObject} from "../../../engine/scene";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {LocalToWorld} from "../../../engine/translation/localToWorld";
import {CollabRole} from "../../project/collabProtocol";
import {CollabRoom} from "../../project/collabRoom";
import {CollabTestLink, TEST_SESSION_URL} from "../../project/collabTestLink";
import {CollabSession} from "../../model/collabSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {Color} from "../../../engine/rendering/color";
import {MOST_PREVIEWED_PER_LAYER} from "../../model/previewLimits";
import {ask, byName, disposeEditorWorlds, editorWorld, framesPass, LEVEL_PATH, waitUntil, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const EFFECT_PATH = "assets/fire.asset.json";
const TORCH_PREFAB = "prefabs/torch.prefab.json";
const TORCH_X = 7;
const OTHER_X = 40;
const BURST = 2;
const LONG_LIFE_MS = 60_000;
const SHORT_LIFE_MS = 50;
const STEPS = 3;
const FRAMES_UNTIL_REPEAT = 60;
const HUGE = 1_000_000_000;
const GAMES_LIMIT = 50_000;
const NOTHING_PLAYS = {emitters: 0, paused: false};
const EFFECT_TEXT = JSON.stringify({format: "jsengine-asset", version: 1, type: "ParticleEffect", fields: {seed: 1, maxPerLayer: 100, layers: [{burst: BURST, lifetimeMs: {min: LONG_LIFE_MS, max: LONG_LIFE_MS}}]}});
const SYSTEMS = [...PARTICLE_SYSTEMS, ...PARTICLE_SPRITE_SYSTEMS];

interface EmitterScene {
    readonly harnessed: Harnessed;
    readonly particles: Particles;
    readonly torch: Entity;
    readonly other: Entity;
}

afterEach(disposeEditorWorlds);

function burstOf(lifetimeMs: number): ParticleEffect {
    return Object.assign(new ParticleEffect(), {layers: [Object.assign(new ParticleLayer(), {burst: BURST, lifetimeMs: new ParticleRange(lifetimeMs)})]});
}

function emitterScene(lifetimeMs = LONG_LIFE_MS): EmitterScene {
    let torch: Entity | undefined, other: Entity | undefined;
    const harnessed = editorWorld(world => {
        createSystems(world, SYSTEMS);
        const emitterAt = (name: string, x: number) => world.entityManager.createEntity(name, [new LocalPosition(x, 0, 0), new LocalToWorld(), Object.assign(new ParticleEmitter(), {effect: burstOf(lifetimeMs)})]);
        torch = emitterAt("torch", TORCH_X);
        other = emitterAt("other", OTHER_X);
    }, {gameplaySystems: PARTICLE_SYSTEMS});
    return {harnessed, particles: particlesOf(harnessed.world), torch: torch!, other: other!};
}

function xsOf(particles: Particles): number[] {
    const xs: number[] = [], drawn = {x: 0, y: 0, z: 0, life: 0, scale: 0, angle: 0, color: Color.BLACK, opacity: 0, clip: 0};
    particles.visitCrowds((crowd, layer) => {
        for (let index = 0; index < crowd.count; index++) if (crowd.drawnInto(drawn, layer, index, 0, 1)) xs.push(Math.round(drawn.x));
    });
    return xs;
}

function agesOf(particles: Particles): number[] {
    const ages: number[] = [], drawn = {x: 0, y: 0, z: 0, life: 0, scale: 0, angle: 0, color: Color.BLACK, opacity: 0, clip: 0};
    particles.visitCrowds((crowd, layer) => {
        if (crowd.count > 0 && crowd.drawnInto(drawn, layer, 0, 0, 1)) ages.push(drawn.life * LONG_LIFE_MS);
    });
    return ages;
}

function previewEvents(harnessed: Harnessed): unknown[] {
    return harnessed.events.flatMap(event => event.kind === "emitterPreviewChanged" ? [{emitters: event.emitters, paused: event.paused}] : []);
}

async function selected({harnessed}: EmitterScene, ...entities: readonly Entity[]): Promise<void> {
    await ask(harnessed, {op: "setSelection", entities});
    await framesPass(harnessed);
}

describe("an emitter in the Scene view", () => {
    test("plays while it is selected and is gone when it is not, while every other emitter and the game's own system stand still", async () => {
        const scene = emitterScene(), {harnessed, particles, torch, other} = scene;
        await framesPass(harnessed);
        expect(particles.aliveCount()).toBe(0);
        await selected(scene, torch);
        expect([xsOf(particles), harnessed.world.tryGetSystem(ParticleSystem)!.enabled]).toEqual([[TORCH_X, TORCH_X], false]);
        await selected(scene, torch, other);
        expect(xsOf(particles)).toEqual([TORCH_X, TORCH_X, OTHER_X, OTHER_X]);
        await selected(scene);
        expect(particles.aliveCount()).toBe(0);
        expect(previewEvents(harnessed)).toEqual([{emitters: 1, paused: false}, {emitters: 2, paused: false}, NOTHING_PLAYS]);
        const emitter = harnessed.world.entityManager.getComponent<ParticleEmitter>(torch, ParticleEmitter)!;
        expect([emitter.started, emitter.dueByLayer]).toEqual([false, []]);
    });

    test("an effect that is over starts again", async () => {
        const scene = emitterScene(SHORT_LIFE_MS), {harnessed, particles, torch} = scene, seen = new Set<number>();
        await ask(harnessed, {op: "setSelection", entities: [torch]});
        for (let frame = 0; frame < FRAMES_UNTIL_REPEAT; frame++) {
            await framesPass(harnessed, 1);
            const count = particles.aliveCount();
            if (seen.has(0) && count > 0) return;
            if (seen.size > 0 || count > 0) seen.add(count);
        }
        throw new Error("the effect did not start again");
    });

    test("it can be paused, moved on step by step and started again", async () => {
        const scene = emitterScene(), {harnessed, particles, torch} = scene, tickMs = harnessed.world.loopTiming.tickDeltaMs;
        await selected(scene, torch);
        expect(await ask(harnessed, {op: "controlEmitterPreview", action: "pause"})).toEqual({emitters: 1, paused: true});
        const [held] = agesOf(particles);
        await framesPass(harnessed);
        expect(agesOf(particles)).toEqual([held]);
        for (let step = 0; step < STEPS; step++) await ask(harnessed, {op: "controlEmitterPreview", action: "step"});
        expect(Math.round((agesOf(particles)[0] - held) / tickMs)).toBe(STEPS);
        await ask(harnessed, {op: "controlEmitterPreview", action: "restart"});
        await framesPass(harnessed);
        expect(particles.aliveCount()).toBe(0);
        expect(await ask(harnessed, {op: "controlEmitterPreview", action: "play"})).toEqual({emitters: 1, paused: false});
        await framesPass(harnessed);
        expect(particles.aliveCount()).toBe(BURST);
        await selected(scene);
        expect(await ask(harnessed, {op: "controlEmitterPreview", action: "pause"})).toEqual(NOTHING_PLAYS);
    });

    test("showing the scene again for a save moves nothing on", async () => {
        const scene = emitterScene(), {harnessed, particles, torch} = scene;
        await selected(scene, torch);
        await ask(harnessed, {op: "controlEmitterPreview", action: "pause"});
        const held = agesOf(particles);
        for (let save = 0; save < STEPS; save++) await ask(harnessed, {op: "serializeEntities", entities: [torch]});
        expect(agesOf(particles)).toEqual(held);
    });

    test("an effect without a sensible limit is held to one while it is shown here, and the game keeps its own", async () => {
        const scene = emitterScene(), {harnessed, particles, torch} = scene, {effect} = harnessed.world.entityManager.getComponent<ParticleEmitter>(torch, ParticleEmitter)!;
        effect!.maxPerLayer = effect!.layers[0].burst = effect!.layers[0].perSecond = HUGE;
        particles.mostPerLayer = GAMES_LIMIT;
        await selected(scene, torch);
        const shown = particles.aliveCount();
        await selected(scene);
        expect([shown, particles.mostPerLayer]).toEqual([MOST_PREVIEWED_PER_LAYER, GAMES_LIMIT]);
    });

    test("Play starts without the particles of the Scene view, and Stop leaves none of the game's behind", async () => {
        const scene = emitterScene(), {harnessed, particles, torch, other} = scene;
        await selected(scene, torch);
        await ask(harnessed, {op: "setMode", mode: "play"});
        await framesPass(harnessed);
        expect(xsOf(particles).sort()).toEqual([OTHER_X, OTHER_X, TORCH_X, TORCH_X]);
        particles.timeScale = 0;
        await ask(harnessed, {op: "setSelection", entities: []});
        await ask(harnessed, {op: "setMode", mode: "edit"});
        await framesPass(harnessed);
        expect([particles.aliveCount(), particles.timeScale]).toEqual([0, 1]);
        await selected(scene, other);
        expect(xsOf(particles)).toEqual([OTHER_X, OTHER_X]);
    });

    test("a playing emitter reaches neither the saved scene, nor its prefab, nor undo, nor the shared project", async () => {
        const emitter: SceneJsonObject = {ParticleEmitter: {effect: {path: EFFECT_PATH}}}, torch = {LocalPosition: {xyz: [TORCH_X, 0, 0]}, ...emitter};
        const instance = {name: "Torch", components: {...torch, PrefabInstance: {sourcePath: TORCH_PREFAB, overrides: [], entities: [{entity: 1, id: 1}]}}};
        const files = new MemoryProjectTree(), room = new CollabRoom();
        files.put(PROJECT_MANIFEST_FILE, JSON.stringify({name: "Game", startScene: LEVEL_PATH}));
        files.put(EFFECT_PATH, EFFECT_TEXT);
        files.put(TORCH_PREFAB, sceneDocumentText(sceneOf({name: "Torch", components: torch})));
        files.put(LEVEL_PATH, sceneDocumentText(sceneOf(instance)));
        const harnessed = editorWorld(world => createSystems(world, SYSTEMS), {gameplaySystems: PARTICLE_SYSTEMS, files: {[EFFECT_PATH]: EFFECT_TEXT}, readProjectText: path => files.readText(path)});
        let session: CollabSession | undefined;
        const workspace = workspaceOver(harnessed, {files, startScene: LEVEL_PATH}, {
            collaboration: {attach: owner => session = new CollabSession(owner, {transport: new CollabTestLink(room, {role: CollabRole.Editor}), url: () => TEST_SESSION_URL, name: "Ada"})},
        });
        await session!.whenConnected();
        await workspace.loadSchemas();
        await workspace.scenes.openStartScene();
        const savedText = async (): Promise<string> => {
            const {main} = workspace.scenes.activeTab;
            return (await ask(harnessed, {op: "saveScene", scene: {id: main!.sceneId!, path: main!.path}})).sceneText;
        };
        const before = await savedText(), entity = byName((await ask(harnessed, {op: "listEntities"})).entities, "Torch")!.entity;
        workspace.select([entity]);
        expect(await waitUntil(() => workspace.emitterPreview.emitters === 1 && particlesOf(harnessed.world).aliveCount() === BURST)).toBe(true);
        await workspace.controlEmitterPreview("pause");
        await workspace.controlEmitterPreview("step");
        const {editedSceneIds, entities} = await ask(harnessed, {op: "listEntities"});
        expect([await savedText() === before, editedSceneIds, entities.length]).toEqual([true, [], 1]);
        expect((await ask(harnessed, {op: "getPrefabOverrides", entity})).overrides).toEqual([]);
        expect([workspace.undo.canUndo, room.loggedOperationCount(LEVEL_PATH), workspace.emitterPreview]).toEqual([false, 0, {emitters: 1, paused: true}]);
    });
});

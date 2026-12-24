import {createSystems} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {HOSTED_WORLD_SYSTEMS, HostedWorldRendering, installHostedProjects} from "@jsengine/engine/hostedWorlds";
import type {HostedProjectCode} from "@jsengine/engine/hostedWorlds";
import {PARTICLE_EFFECT_SCHEMA_ENTRY, PARTICLE_EFFECT_TYPE_NAME} from "@jsengine/engine/particles";
import {startGame} from "@jsengine/engine/project";
import type {StartProject} from "@jsengine/engine/project";
import {SPRITE_IMAGE_ASSET_TYPE_ENTRY} from "@jsengine/engine/rendering/2d";
import {MESH_ASSET_TYPE_ENTRY} from "@jsengine/engine/rendering/3d";
import type {SceneJsonObject} from "@jsengine/engine/scene";
import {TASK_SYSTEMS} from "@jsengine/engine/tasks";
import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Parent} from "@jsengine/engine/translation";
import {UiScroll, UiText} from "@jsengine/engine/ui";
import {MOST_PREVIEWED_PER_LAYER} from "../../model/previewLimits";
import {ParticlePreviewSystem} from "../previews/particles/scripts/particlePreviewSystem";
import {PreviewedEffect} from "../previews/particles/scripts/previewedEffect";
import {DataAssetsTestWorld, TUNING, TUNING_PATH} from "./dataAssetsTestHarness";
import {PARTICLE_PREVIEW_PROJECT} from "./particlePreview";
import type {ParticlePreview} from "./particlePreview";
import {EditorAppParticlePreviewSystem} from "./particlePreviewPanel";
import {PAUSE_TEXT, PLAY_TEXT} from "./particlePreviewParts";

const SCENE = "scenes/preview.scene.json";
const EFFECT_PATH = "assets/sparks.asset.json";
const EFFECT_FILE = "sparks.asset.json";
const PICTURE_PATH = "art/spark.pattern.json";
const PATTERN_TEXT = JSON.stringify({format: "jsengine-sprite-pattern", version: 1, rows: ["w"], palette: [{char: "w", rgb: "#ffffff"}]});
const SHAPE_PATH = "models/spark.obj";
const SHAPE_TEXT = "mtllib looks.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvn 0 0 1\nusemtl Skin\nf 1/1/1 2/1/1 3/1/1\n";
const ONE_PIXEL_PICTURE = "P6 1 1 255\nabc";
const MOST = "maxPerLayer";
const HUGE = 1_000_000_000;
const FRAME_MS = 20;
const LIFETIME_MS = 10_000;
const BURST = 3;
const SHOWN = {width: 40, height: 14};
const HOST = {schemas: [PARTICLE_EFFECT_SCHEMA_ENTRY, SPRITE_IMAGE_ASSET_TYPE_ENTRY, MESH_ASSET_TYPE_ENTRY], startScene: SCENE};

const apps: PreviewTestWorld[] = [];

const startPreview: StartProject = (world, {backendSystems = [], ...host} = {}) => startGame(world, {...host, ...HOST, systems: [...backendSystems, ParticlePreviewSystem]});

async function previewCode(): Promise<HostedProjectCode> {
    return {startProject: startPreview, passes: [], backendSystems: [], hostSchemas: []};
}

function effectFields(layer: SceneJsonObject = {}): SceneJsonObject {
    return {seed: 1, [MOST]: 100, layers: [{burst: BURST, lifetimeMs: {min: LIFETIME_MS, max: LIFETIME_MS}, ...layer}]};
}

class PreviewTestWorld extends DataAssetsTestWorld {
    public constructor(private readonly memory = new MemoryPlatform({files: {[`${PARTICLE_PREVIEW_PROJECT}/${SCENE}`]: JSON.stringify({format: "jsengine-scene", version: 3, entities: []})}})) {
        super(memory);
        const {world, editorWorld} = this;
        editorWorld.resourceSchemas.push({typeName: PARTICLE_EFFECT_TYPE_NAME, fields: [{key: "seed", kind: "number", nullable: false}, {key: MOST, kind: "number", nullable: false}, {key: "layers", kind: "custom", typeName: "Layers"}]});
        world.resources.insert(new HostedWorldRendering("cells", () => {}));
        installHostedProjects(world, [PARTICLE_PREVIEW_PROJECT], {hostedProjects: {backend: "cells", projects: {[PARTICLE_PREVIEW_PROJECT]: previewCode}}});
        createSystems(world, [...TASK_SYSTEMS, ...HOSTED_WORLD_SYSTEMS, EditorAppParticlePreviewSystem]);
    }

    public get preview(): ParticlePreview {
        return this.state.particlePreview!.preview;
    }

    public get child(): World {
        return this.preview.hosted.child;
    }

    public get alive(): number {
        return this.child.resources.get(PreviewedEffect).aliveCount;
    }

    public get statusText(): string {
        return this.component(this.state.particlePreview!.status, UiText).text;
    }

    public button(name: "restart" | "pause" | "step"): Entity {
        return this.state.particlePreview![name];
    }

    public async play(frames: number): Promise<void> {
        for (let frame = 0; frame < frames; frame++) {
            this.memory.advance(FRAME_MS);
            this.world.step(FRAME_MS);
        }
        await this.settle();
    }
}

async function openEffect(app: PreviewTestWorld, fields: SceneJsonObject): Promise<PreviewTestWorld> {
    apps.push(app);
    app.files.put(EFFECT_PATH, JSON.stringify({format: "jsengine-asset", version: 1, type: PARTICLE_EFFECT_TYPE_NAME, fields}));
    await app.open();
    await app.click(app.rowOf(EFFECT_FILE)!);
    await app.settle();
    app.preview.hosted.frames.show(SHOWN.width, SHOWN.height);
    await app.settle();
    await app.play(3);
    return app;
}

function effectOpened(fields: SceneJsonObject = effectFields()): Promise<PreviewTestWorld> {
    return openEffect(new PreviewTestWorld(), fields);
}

afterEach(() => {
    for (const app of apps.splice(0)) {
        app.dispose();
        app.world.stop();
    }
});

describe("the preview of an opened particle effect", () => {
    test("plays the effect above its fields and says how many particles live", async () => {
        const app = await effectOpened();
        expect([app.preview.hosted.state, app.alive, app.statusText]).toEqual(["running", BURST, "3 particles"]);
    });

    test("stands beside the fields, so that scrolling them leaves it in view", async () => {
        const app = await effectOpened(), {world} = app, parentOf = (entity: Entity): Entity => app.component(entity, Parent).entity;
        const [fields, preview] = app.state.details;
        expect([app.component(parentOf(fields), UiScroll).verticalScrollEnabled, parentOf(preview) === parentOf(parentOf(fields)), world.entityManager.getComponent(parentOf(preview), UiScroll)]).toEqual([true, true, undefined]);
    });

    test("a data asset of another type has none, and leaving the effect ends its world", async () => {
        const app = await effectOpened(), {hosted} = app.preview;
        await app.click(app.rowOf(TUNING_PATH.split("/").at(-1)!)!);
        await app.settle();
        expect([app.project.dataAssets!.selectedPath, app.state.particlePreview, hosted.state, app.rowNames().includes(TUNING)]).toEqual([TUNING_PATH, undefined, "closed", true]);
    });

    test("an unsaved value shows at once and the file stays as it is", async () => {
        const app = await effectOpened(), before = app.files.text(EFFECT_PATH);
        await app.typeAndSubmit(app.widgetOf(app.state.form.bindingOf(PARTICLE_EFFECT_TYPE_NAME, MOST)), "2");
        await app.settle();
        await app.play(3);
        expect([app.alive, app.statusText, app.project.dataAssets!.dirty, app.files.text(EFFECT_PATH) === before]).toEqual([2, "2 particles", true, true]);
    });

    test("Pause, Step and Restart work on the preview alone", async () => {
        const app = await effectOpened(effectFields({burst: 0, perSecond: 1000 / FRAME_MS}));
        const pause = app.button("pause"), pauseText = (): string => app.shownTexts().filter(text => text === PAUSE_TEXT || text === PLAY_TEXT).join();
        const texts = [pauseText()];
        await app.click(pause);
        await app.play(1);
        const held = app.alive;
        await app.play(5);
        texts.push(pauseText());
        expect(app.alive).toBe(held);
        await app.click(app.button("step"));
        await app.play(1);
        expect(app.alive > held).toBe(true);
        await app.click(app.button("restart"));
        await app.play(1);
        expect(app.alive).toBe(0);
        await app.click(pause);
        await app.play(5);
        texts.push(pauseText());
        expect([app.alive > 0, app.project.dataAssets!.dirty, texts]).toEqual([true, false, [PAUSE_TEXT, PLAY_TEXT, PAUSE_TEXT]]);
    });

    test("it rests while nothing of it shows and goes on when it shows again", async () => {
        const app = await effectOpened(), {hosted} = app.preview;
        hosted.frames.hide();
        await app.play(5);
        const tick = app.child.time.tickCount;
        await app.play(5);
        expect([hosted.resting, app.child.time.tickCount]).toEqual([true, tick]);
        hosted.frames.show(SHOWN.width, SHOWN.height);
        await app.play(5);
        expect([hosted.resting, app.child.time.tickCount > tick]).toEqual([false, true]);
    });

    test("a picture that is missing is named, and the effect plays as soon as the file is there", async () => {
        const app = await effectOpened(effectFields({image: {path: PICTURE_PATH}}));
        expect([app.alive, app.statusText.includes(PICTURE_PATH)]).toEqual([0, true]);
        app.files.put(PICTURE_PATH, PATTERN_TEXT);
        app.files.announce([PICTURE_PATH]);
        await app.settle();
        await app.play(3);
        expect([app.alive, app.statusText]).toEqual([BURST, "3 particles"]);
    });

    test("a shape comes with the material and picture files it names", async () => {
        const app = new PreviewTestWorld();
        app.files.put(SHAPE_PATH, SHAPE_TEXT);
        app.files.put("models/looks.mtl", "newmtl Skin\nmap_Kd skin.ppm\n");
        app.files.put("models/skin.ppm", ONE_PIXEL_PICTURE);
        await openEffect(app, effectFields({mesh: {path: SHAPE_PATH}}));
        const {mesh} = app.child.resources.get(PreviewedEffect).effect!.layers[0];
        expect([app.statusText, mesh?.materials.map(({name, diffuseTexture}) => [name, diffuseTexture?.width])]).toEqual(["3 particles", [["Skin", 1]]]);
    });

    test("numbers far too large are held to a limit the preview names", async () => {
        const app = await effectOpened({seed: 1, [MOST]: HUGE, layers: [{burst: HUGE, perSecond: HUGE, lifetimeMs: {min: LIFETIME_MS, max: LIFETIME_MS}}]});
        expect(app.statusText).toBe(`${MOST_PREVIEWED_PER_LAYER} particles, the preview shows at most ${MOST_PREVIEWED_PER_LAYER} of a layer`);
    });
});

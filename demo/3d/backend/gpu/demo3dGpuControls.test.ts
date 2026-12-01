import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {World} from "@jsengine/engine/core";
import {Input, inputMapOf, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import {GpuRenderBackend} from "@jsengine/engine/rendering";
import {GpuMeshPassSettings, GpuPostProcessSettings, GpuShadowSettings, REINHARD_TONE_MAPPING} from "@jsengine/backends/gpu";
import {Demo3dConfig} from "../../generated/config";
import {Demo3dGpuControlsSystem} from "./demo3dGpuControlsSystem";
import {projectInputActionNames} from "../../generated/inputActions";

const TUNED_STRENGTH = 0.4;
const TUNED_EXPOSURE = 1.6;
const STEPS_FOR_COMMANDS = 2;
const NOT_REPEATED = false;

function demoWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(new GpuRenderBackend());
    world.resources.insert(new Demo3dConfig());
    world.resources.insert(inputMapOf({
        ...Object.fromEntries(Object.values(projectInputActionNames).map(name => [name, {}])),
        toggleTextureFiltering: {keys: [Key.M]},
        cycleSurfaceShader: {keys: [Key.O]},
        toggleShadows: {keys: [Key.U]},
        togglePostProcessing: {keys: [Key.C]},
    }));
    return world;
}

function step(world: World, times: number = 1): void {
    for (let i = 0; i < times; i++) world.step();
}

function tap(world: World, key: Key): void {
    const input = world.resources.get(Input);
    input.enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
    step(world, STEPS_FOR_COMMANDS);
    input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    step(world);
}

describe("Demo3dGpuControlsSystem shadow toggle", () => {
    test("the shadow key takes GpuShadowSettings off the settings entity, and puts the same tuning back on the next press", () => {
        const world = demoWorld();
        const tuning = Object.assign(new GpuShadowSettings(), {strength: TUNED_STRENGTH});
        const settings = world.entityManager.createEntity("settings", [new GpuMeshPassSettings(), tuning]);
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.U);
        expect(world.entityManager.getComponent(settings, GpuShadowSettings)).toBe(undefined);
        expect(world.entityManager.getComponent(settings, GpuMeshPassSettings)).not.toBe(undefined);
        tap(world, Key.U);
        expect(world.entityManager.getComponent<GpuShadowSettings>(settings, GpuShadowSettings)?.strength).toBe(TUNED_STRENGTH);
    });

    test("pressed with no shadow settings anywhere, the key adds default shadow settings to the gpu settings entity", () => {
        const world = demoWorld();
        const settings = world.entityManager.createEntity("settings", [new GpuMeshPassSettings()]);
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.U);
        expect(world.entityManager.getComponent<GpuShadowSettings>(settings, GpuShadowSettings)?.mapSize).toBe(new GpuShadowSettings().mapSize);
    });
});

describe("Demo3dGpuControlsSystem post-processing toggle", () => {
    test("the post-processing key takes GpuPostProcessSettings off the settings entity, and puts the same tuning back on the next press", () => {
        const world = demoWorld();
        const tuning = Object.assign(new GpuPostProcessSettings(), {exposure: TUNED_EXPOSURE, toneMapping: REINHARD_TONE_MAPPING});
        const settings = world.entityManager.createEntity("settings", [new GpuMeshPassSettings(), new GpuShadowSettings(), tuning]);
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.C);
        expect(world.entityManager.getComponent(settings, GpuPostProcessSettings)).toBe(undefined);
        expect(world.entityManager.getComponent(settings, GpuShadowSettings)).not.toBe(undefined);
        tap(world, Key.C);
        const restored = world.entityManager.getComponent<GpuPostProcessSettings>(settings, GpuPostProcessSettings);
        expect([restored?.exposure, restored?.toneMapping]).toEqual([TUNED_EXPOSURE, REINHARD_TONE_MAPPING]);
    });

    test("pressed with no post-processing settings anywhere, the key adds default settings to the gpu settings entity", () => {
        const world = demoWorld();
        const settings = world.entityManager.createEntity("settings", [new GpuMeshPassSettings()]);
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.C);
        expect(world.entityManager.getComponent<GpuPostProcessSettings>(settings, GpuPostProcessSettings)?.bloomMipLevels).toBe(new GpuPostProcessSettings().bloomMipLevels);
        expect(world.entityManager.getComponent(settings, GpuShadowSettings)).toBe(undefined);
    });
});

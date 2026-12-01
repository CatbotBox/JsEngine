import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {World} from "@jsengine/engine/core";
import {Input, inputMapOf, Key, NO_MODIFIERS} from "@jsengine/engine/input";
import {GpuRenderBackend} from "@jsengine/engine/rendering";
import {GpuMeshPassSettings, GpuPostProcessSettings, GpuShadowSettings, REINHARD_TONE_MAPPING} from "@jsengine/backends/gpu";
import {Demo3dConfig} from "../../scripts/config";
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
    test("the shadow key removes the GpuShadowSettings resource, and puts the same tuning back on the next press", () => {
        const world = demoWorld();
        const tuning = Object.assign(new GpuShadowSettings(), {strength: TUNED_STRENGTH});
        world.resources.insert(new GpuMeshPassSettings());
        world.resources.insert(tuning);
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.U);
        expect(world.resources.tryGet(GpuShadowSettings)).toBe(undefined);
        expect(world.resources.tryGet(GpuMeshPassSettings)).not.toBe(undefined);
        tap(world, Key.U);
        expect(world.resources.tryGet(GpuShadowSettings)?.strength).toBe(TUNED_STRENGTH);
    });

    test("pressed with no shadow settings, the key inserts a default GpuShadowSettings resource", () => {
        const world = demoWorld();
        world.resources.insert(new GpuMeshPassSettings());
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.U);
        expect(world.resources.tryGet(GpuShadowSettings)?.mapSize).toBe(new GpuShadowSettings().mapSize);
    });
});

describe("Demo3dGpuControlsSystem post-processing toggle", () => {
    test("the post-processing key removes the GpuPostProcessSettings resource, and puts the same tuning back on the next press", () => {
        const world = demoWorld();
        const tuning = Object.assign(new GpuPostProcessSettings(), {exposure: TUNED_EXPOSURE, toneMapping: REINHARD_TONE_MAPPING});
        world.resources.insert(new GpuMeshPassSettings());
        world.resources.insert(new GpuShadowSettings());
        world.resources.insert(tuning);
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.C);
        expect(world.resources.tryGet(GpuPostProcessSettings)).toBe(undefined);
        expect(world.resources.tryGet(GpuShadowSettings)).not.toBe(undefined);
        tap(world, Key.C);
        const restored = world.resources.tryGet(GpuPostProcessSettings);
        expect([restored?.exposure, restored?.toneMapping]).toEqual([TUNED_EXPOSURE, REINHARD_TONE_MAPPING]);
    });

    test("pressed with no post-processing settings, the key inserts a default GpuPostProcessSettings resource", () => {
        const world = demoWorld();
        world.resources.insert(new GpuMeshPassSettings());
        world.getOrCreateSystem(Demo3dGpuControlsSystem);
        step(world);
        tap(world, Key.C);
        expect(world.resources.tryGet(GpuPostProcessSettings)?.bloomMipLevels).toBe(new GpuPostProcessSettings().bloomMipLevels);
        expect(world.resources.tryGet(GpuShadowSettings)).toBe(undefined);
    });
});

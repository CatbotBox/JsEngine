import {World} from "../../core";
import type {Entity} from "../../core";
import {Camera} from "../../rendering/camera";
import {CellsRenderBackend} from "../../rendering/renderBackend";
import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {LocalPosition} from "../../translation/localPosition";
import {CameraShake, CameraShakeSystem, shakeCamera} from "./cameraShake";

const FRAME_MS = 50;
const REST_X = 4;
const REST_Y = -3;
const KICK = {amplitudeUnits: 8, durationMs: 4 * FRAME_MS};
const FRAMES_PAST_KICK = 6;

function shakenWorld(): {readonly world: World; readonly camera: Entity} {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(CameraShakeSystem);
    return {world, camera: world.entityManager.createEntity("camera", [new Camera(), Object.assign(new LocalPosition(), {x: REST_X, y: REST_Y})])};
}

function offsetsOf(world: World, camera: Entity, frames: number): number[][] {
    return Array.from({length: frames}, () => {
        world.step(FRAME_MS);
        const {x, y} = world.entityManager.getComponent<LocalPosition>(camera, LocalPosition)!;
        return [x - REST_X, y - REST_Y];
    });
}

describe("shakeCamera", () => {
    test("moves the camera around its place by less and less, and leaves it where it was", () => {
        const {world, camera} = shakenWorld();
        shakeCamera(world, KICK);
        const reaches = offsetsOf(world, camera, FRAMES_PAST_KICK).map(([x, y]) => Math.round(Math.hypot(x, y)));
        expect(reaches).toEqual([6, 4, 2, 0, 0, 0]);
    });

    test("moves by whole cells in a terminal", () => {
        const {world, camera} = shakenWorld();
        world.resources.insert(new CellsRenderBackend());
        shakeCamera(world, KICK);
        const offsets = offsetsOf(world, camera, 1)[0];
        expect(offsets.some(offset => offset !== 0) && offsets.every(Number.isInteger) && offsets[1] % 2 === 0).toBe(true);
    });

    test("a weaker kick doesn't calm a stronger one, and no scale means no shake", () => {
        const {world} = shakenWorld(), shake = world.resources.getOrCreate(CameraShake);
        shakeCamera(world, KICK, 0);
        expect(shake.amplitudeNow()).toBe(0);
        shakeCamera(world, KICK);
        shakeCamera(world, KICK, 0.5);
        expect(shake.amplitudeNow()).toBe(KICK.amplitudeUnits);
        shakeCamera(world, KICK, 2);
        expect(shake.amplitudeNow()).toBe(2 * KICK.amplitudeUnits);
    });
});

import {World} from "../../core";
import type {Entity} from "../../core";
import {Camera} from "../../rendering/camera";
import {CellsRenderBackend} from "../../rendering/renderBackend";
import {RenderCameraOverride} from "../../rendering/renderCameraOverride";
import {ScreenSize} from "../../rendering/screenSize";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../rendering/screenUnits";
import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {LocalPosition} from "../../translation/localPosition";
import {CameraShake, CameraShakeSystem, shakeCamera} from "./cameraShake";

const FRAME_MS = 50;
const REST_X = 4;
const REST_Y = -3;
const KICK = {amplitudeUnits: 8, durationMs: 4 * FRAME_MS};
const FRAMES_PAST_KICK = 6;
const KICKS = 5;
const REACH_PRECISION = 1000;

function addCamera(world: World, name: string): Entity {
    return world.entityManager.createEntity(name, [new Camera(), new ScreenSize(), Object.assign(new LocalPosition(), {x: REST_X, y: REST_Y})]);
}

function shakenWorld(): {readonly world: World; readonly camera: Entity} {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(CameraShakeSystem);
    return {world, camera: addCamera(world, "camera")};
}

function reachOf(world: World, camera: Entity): number {
    const {x, y} = world.entityManager.getComponent<LocalPosition>(camera, LocalPosition)!;
    return Math.round(Math.hypot(x - REST_X, y - REST_Y) * REACH_PRECISION) / REACH_PRECISION;
}

function reachesOf(world: World, cameras: readonly Entity[], frames: number): number[][] {
    return Array.from({length: frames}, () => {
        world.step(FRAME_MS);
        return cameras.map(camera => reachOf(world, camera));
    });
}

describe("shakeCamera", () => {
    test("moves the camera around its place by less and less, and leaves it where it was", () => {
        const {world, camera} = shakenWorld();
        shakeCamera(world, KICK);
        expect(reachesOf(world, [camera], FRAMES_PAST_KICK)).toEqual([[6], [4], [2], [0], [0], [0]]);
    });

    test("moves by whole cells in a terminal", () => {
        const {world, camera} = shakenWorld();
        world.resources.insert(new CellsRenderBackend());
        shakeCamera(world, KICK);
        world.step(FRAME_MS);
        const {x, y} = world.entityManager.getComponent<LocalPosition>(camera, LocalPosition)!, rows = (y - REST_Y) / SCREEN_UNIT_HEIGHT_PER_WIDTH;
        expect(reachOf(world, camera) > 0 && Number.isInteger(x) && Number.isInteger(rows)).toBe(true);
    });

    test("only the drawn camera moves, and after several kicks both are where they were", () => {
        const {world, camera} = shakenWorld(), other = addCamera(world, "other");
        world.resources.insert(new RenderCameraOverride(camera));
        for (let kick = 0; kick < KICKS; kick++) {
            shakeCamera(world, KICK);
            expect(reachesOf(world, [camera, other], 4)).toEqual([[6, 0], [4, 0], [2, 0], [0, 0]]);
        }
    });

    test("two cameras of which none is named draw nothing, so neither moves", () => {
        const {world, camera} = shakenWorld(), other = addCamera(world, "other");
        shakeCamera(world, KICK);
        expect(reachesOf(world, [camera, other], 2)).toEqual([[0, 0], [0, 0]]);
    });

    test("the shake moves on to the camera that is drawn next and leaves the old one where it was", () => {
        const {world, camera} = shakenWorld(), other = addCamera(world, "other"), named = world.resources.insert(new RenderCameraOverride(camera));
        shakeCamera(world, KICK);
        expect(reachesOf(world, [camera, other], 1)).toEqual([[6, 0]]);
        named.camera = other;
        expect(reachesOf(world, [camera, other], 3)).toEqual([[0, 4], [0, 2], [0, 0]]);
    });

    test("a camera switched off during a shake is back at its place, also when it is switched on again", () => {
        const {world, camera} = shakenWorld();
        shakeCamera(world, KICK);
        expect(reachesOf(world, [camera], 1)).toEqual([[6]]);
        world.entityManager.setEnabledState(camera, false);
        expect(reachesOf(world, [camera], 1)).toEqual([[0]]);
        world.entityManager.setEnabledState(camera, true);
        expect(reachesOf(world, [camera], 2)).toEqual([[2], [0]]);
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

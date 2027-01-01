import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Vec, Vec3} from "../../engine/math";
import {PhysicsSettings} from "../../engine/physics";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {speedUp, Tuner, TunerSystem} from "./fixtures/generated/resources";

const START_HERTZ = 50;
const FASTER_HERTZ = 5;
const FINER_SUBSTEPS = 6;
const SCRIPT_HERTZ = 100;
const TICK_MS = 20;

function tunedWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(TunerSystem);
    return world;
}

function startSettings(): PhysicsSettings {
    return Object.assign(new PhysicsSettings(), {contactHertz: START_HERTZ, gravityUnitsPerSecondSquared: Vec3.alloc(1, -10, 2)});
}

function tunerIn(world: World): Entity {
    return world.entityManager.createEntity("tuner", [new Tuner()]);
}

describe("resource nodes at runtime", () => {
    test("Set and Add change an engine resource once per owner, a vector in place, and a graph function and a later node see the change", () => {
        const world = tunedWorld(), settings = world.resources.insert(startSettings()), gravity = settings.gravityUnitsPerSecondSquared;
        const first = tunerIn(world), second = tunerIn(world);
        world.step(TICK_MS);
        expect(world.resources.get(PhysicsSettings)).toBe(settings);
        expect([settings.solverSubsteps, settings.contactHertz]).toEqual([FINER_SUBSTEPS, START_HERTZ + 2 * FASTER_HERTZ]);
        expect(settings.gravityUnitsPerSecondSquared).toBe(gravity);
        expect(Vec.toArray(gravity)).toEqual([1, -8, 2]);
        expect([first, second].map(entity => world.entityManager.getComponent<Tuner>(entity, Tuner)!.seenHertz)).toEqual([START_HERTZ + FASTER_HERTZ, START_HERTZ + 2 * FASTER_HERTZ]);
    });

    test("a graph waits until the resource exists, and a script can call the graph function that changes it", () => {
        const world = tunedWorld(), tuner = tunerIn(world);
        world.step(TICK_MS);
        expect(world.resources.tryGet(PhysicsSettings)).toBeUndefined();
        const settings = world.resources.insert(startSettings());
        speedUp(world, tuner, SCRIPT_HERTZ);
        expect(settings.contactHertz).toBe(START_HERTZ + SCRIPT_HERTZ);
        world.step(TICK_MS);
        expect(settings.contactHertz).toBe(START_HERTZ + SCRIPT_HERTZ + FASTER_HERTZ);
    });
});

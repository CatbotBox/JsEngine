import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {HeldSystems} from "./heldSystems";
import {System} from "./system";
import {World} from "./world";

class Walking extends System {
    onUpdate(): void {
    }
}

class Shooting extends System {
    onUpdate(): void {
    }
}

class Missing extends System {
    onUpdate(): void {
    }
}

describe("HeldSystems", () => {
    test("switches its systems off, and back to what each was before", () => {
        const world = new World({platform: new MemoryPlatform()}), held = new HeldSystems();
        const walking = world.getOrCreateSystem(Walking), shooting = world.getOrCreateSystem(Shooting);
        shooting.enabled = false;
        held.holdOnly(world, [Walking, Shooting, Missing]);
        expect([walking.enabled, shooting.enabled]).toEqual([false, false]);
        held.holdOnly(world, [Shooting]);
        expect([walking.enabled, shooting.enabled]).toEqual([true, false]);
        held.release();
        expect([walking.enabled, shooting.enabled]).toEqual([true, false]);
    });
});

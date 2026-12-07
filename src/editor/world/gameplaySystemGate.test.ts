import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {System} from "../../engine/core";
import {World} from "../../engine/core/world";
import {GameplaySystemGate, GameplayTickCounterSystem} from "./gameplaySystemGate";

class SimulationSystem extends System {
    public onUpdate(): void {
    }
}

class LookSystem extends System {
    override derivesOnlyPresentation(): boolean {
        return true;
    }

    public onUpdate(): void {
    }
}

const ENABLED = true;
const DISABLED = false;
const NOT_HELD = false;

describe("the gameplay gate", () => {
    test("holds simulation systems while editing and leaves presentation-only systems running, also while previewing", () => {
        const world = new World({platform: new MemoryPlatform()});
        const simulation = world.getOrCreateSystem(SimulationSystem);
        const look = world.getOrCreateSystem(LookSystem);
        world.getOrCreateSystem(GameplayTickCounterSystem);
        const gate = new GameplaySystemGate(world, [SimulationSystem, LookSystem]);

        gate.suspend();
        expect([simulation.enabled, look.enabled, gate.holds(look)]).toEqual([DISABLED, ENABLED, NOT_HELD]);
        expect(gate.gameplaySystems().map(system => system.constructor)).toEqual([GameplayTickCounterSystem, SimulationSystem]);

        gate.admitOnly(system => system === simulation);
        expect([simulation.enabled, look.enabled]).toEqual([ENABLED, ENABLED]);

        gate.suspend();
        gate.resume();
        expect([simulation.enabled, look.enabled]).toEqual([ENABLED, ENABLED]);
    });
});

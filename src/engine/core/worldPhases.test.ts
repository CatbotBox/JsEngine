import {beforeEach, describe, expect, test} from "../testing/harness";
import type {World} from "./world";
import {SystemGroup} from "./systemGroup";
import type {System, SystemCtor} from "./system";
import {PresentationSystemGroup} from "./presentationSystemGroup";
import {RootSystemGroup} from "./rootSystemGroup";
import {commandBufferOf, EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {EntityQuery} from "./entityQuery";
import {loggedWorld, Marker, probe} from "./runningListTestFixtures";

const TICK_DELTA_MS = 10;
const FRAME_DELTA_MS = 4;
const HALF_TICK = 0.5;

let world: World;
let log: string[];

class ProbePresentationGroup extends PresentationSystemGroup {
}

beforeEach(() => {
    ({world, log} = loggedWorld());
    world.createSystem(probe(log, "simulation", {before: () => [ProbePresentationGroup], run: ({time}) => log.push(`${time.deltaTimeMs} ms`)}));
    world.createSystem(probe(log, "presentation", {
        group: () => ProbePresentationGroup,
        run: ({time}) => log.push(`${time.deltaTimeMs} ms alpha ${time.tickAlpha} markers ${new EntityQuery(world, [Marker]).enabledEntityCount()}`),
    }));
});

describe("World phases", () => {
    test("step runs one simulation tick, then one presentation, each seeing its own delta", () => {
        world.step(TICK_DELTA_MS);
        expect(log).toEqual(["simulation", "10 ms", "presentation", "10 ms alpha 0 markers 0"]);
        const {tickCount, frameCount, tickDeltaTimeMs, frameDeltaTimeMs} = world.time;
        expect([tickCount, frameCount, tickDeltaTimeMs, frameDeltaTimeMs]).toEqual([1, 1, TICK_DELTA_MS, TICK_DELTA_MS]);
    });

    test("stepSimulation runs only the simulation; renderFrame runs only the presentation with the frame delta", () => {
        world.stepSimulation(TICK_DELTA_MS);
        expect(log).toEqual(["simulation", "10 ms"]);
        world.renderFrame(FRAME_DELTA_MS, HALF_TICK);
        expect(log.slice(2)).toEqual(["presentation", "4 ms alpha 0.5 markers 0"]);
        const {tickCount, frameCount, deltaTimeMs, frameDeltaTimeMs} = world.time;
        expect([tickCount, frameCount, deltaTimeMs, frameDeltaTimeMs]).toEqual([1, 1, TICK_DELTA_MS, FRAME_DELTA_MS]);
    });

    test("commands ordered after the presentation play back at the end of a step, but at the start of a tick on its own, so the next frame sees them", () => {
        world.createSystem(probe(log, "after presentation", {after: () => [ProbePresentationGroup], before: () => [EntityCommandBufferSystem]}));
        const marked = commandBufferOf(world).createEntity("marked", [new Marker()]);
        world.step(TICK_DELTA_MS);
        expect(log).toEqual(["simulation", "10 ms", "presentation", "10 ms alpha 0 markers 0", "after presentation"]);
        expect(world.entityManager.exists(marked)).toBe(true);

        log.length = 0;
        commandBufferOf(world).createEntity("second", [new Marker()]);
        world.stepSimulation(TICK_DELTA_MS);
        world.renderFrame(FRAME_DELTA_MS);
        expect(log).toEqual(["after presentation", "simulation", "10 ms", "presentation", "4 ms alpha 0 markers 2"]);
    });

    test("a disabled root group runs neither phase", () => {
        world.getOrCreateSystem(RootSystemGroup).enabled = false;
        world.step(TICK_DELTA_MS);
        world.stepSimulation(TICK_DELTA_MS);
        world.renderFrame(FRAME_DELTA_MS);
        expect(log).toEqual([]);
    });

    test("a presentation group nested in a simulation group runs with the simulation", () => {
        class OuterSimulationGroup extends SystemGroup {
            override updateBefore(): readonly SystemCtor<System>[] {
                return [ProbePresentationGroup];
            }
        }

        class NestedPresentationGroup extends PresentationSystemGroup {
            override systemGroup() {
                return OuterSimulationGroup;
            }
        }

        world.createSystem(probe(log, "nested", {group: () => NestedPresentationGroup}));
        world.stepSimulation(TICK_DELTA_MS);
        expect(log).toEqual(["simulation", "10 ms", "nested"]);
    });
});

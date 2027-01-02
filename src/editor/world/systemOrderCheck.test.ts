import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Component, Resource, System, World} from "../../engine/core";
import type {EntityQuery} from "../../engine/core";
import {QueryAccessRecorder} from "../../engine/core/systemIntrospection";
import {SystemOrderCheck} from "./systemOrderCheck";

class Heat extends Component {
}

class Hood extends Component {
}

class Burner extends Component {
}

class HeatSystem extends System {
    private readonly heated = this.createEntityQuery([Heat, Burner]);

    public onUpdate(): void {
        this.heated.stream({write: {heat: Heat}}).forEach(() => undefined);
    }
}

class CoolSystem extends System {
    private readonly cooled: EntityQuery = this.createEntityQuery([Heat, Hood]) as unknown as EntityQuery;

    public onUpdate(): void {
        this.cooled.stream({read: {heat: Heat}}).forEach(() => undefined);
    }
}

class Gas extends Resource {
}

class LightSystem extends System {
    protected override onCreate(): void {
        this.declaredResources = {writes: [Gas]};
    }

    public onUpdate(): void {
    }
}

class GaugeSystem extends System {
    protected override onCreate(): void {
        this.declaredResources = {reads: [Gas]};
    }

    public onUpdate(): void {
    }
}

class LateSystem extends System {
    public onUpdate(): void {
    }
}

function kitchen() {
    const world = new World({platform: new MemoryPlatform()}), recorder = new QueryAccessRecorder(world), check = new SystemOrderCheck(world, recorder);
    const heat = world.getOrCreateSystem(HeatSystem), cool = world.getOrCreateSystem(CoolSystem);
    world.entityManager.createEntity("stove", [new Heat(), new Burner()]);
    world.entityManager.createEntity("pan", [new Heat(), new Hood()]);
    const step = (): void => {
        recorder.attach();
        try {
            world.step();
        } finally {
            recorder.detach();
        }
    };
    return {world, heat, cool, step, order: () => check.orderOf([...world.systems()])};
}

describe("SystemOrderCheck", () => {
    test("tells each system of a pair about the other one, from its own side", () => {
        const {world, heat, cool, step, order} = kitchen();
        world.entityManager.createEntity("oven", [new Heat(), new Burner(), new Hood()]);
        expect([order().peersOf(heat).length, order().notSeenRunning.has(heat)]).toEqual([0, true]);
        step();
        const [afterHeat] = order().peersOf(heat), [beforeCool] = order().peersOf(cool);
        expect([afterHeat.system === cool, afterHeat.runsFirst, afterHeat.shared.map(({firstWrites, secondWrites}) => [firstWrites, secondWrites])]).toEqual([true, false, [[true, false]]]);
        expect([beforeCool.system === heat, beforeCool.runsFirst, beforeCool.shared.map(({firstWrites, secondWrites}) => [firstWrites, secondWrites])]).toEqual([true, true, [[false, true]]]);
        expect(order().notSeenRunning.has(heat)).toBe(false);
    });

    test("tells both systems about a resource they declare, each from its own side", () => {
        const {world, order} = kitchen(), light = world.getOrCreateSystem(LightSystem), gauge = world.getOrCreateSystem(GaugeSystem);
        const usesOf = (system: System) => order().peersOf(system).map(peer => peer.sharedResources.map(({type, firstWrites, secondWrites}) => [type, firstWrites, secondWrites]));
        expect([usesOf(light), usesOf(gauge)]).toEqual([[[[Gas, true, false]]], [[[Gas, false, true]]]]);
    });

    test("checks again only after the systems, their accesses or the kinds of entities they saw changed", () => {
        const {world, heat, step, order} = kitchen();
        const beforeRunning = order();
        expect(order()).toBe(beforeRunning);
        step();
        const recorded = order();
        expect([recorded === beforeRunning, recorded.peersOf(heat).length]).toEqual([false, 0]);
        step();
        expect(order()).toBe(recorded);
        world.entityManager.createEntity("oven", [new Heat(), new Burner(), new Hood()]);
        expect(order()).toBe(recorded);
        step();
        const shared = order();
        expect(shared.peersOf(heat).length).toBe(1);
        world.getOrCreateSystem(LateSystem);
        expect(order() === shared).toBe(false);
    });
});

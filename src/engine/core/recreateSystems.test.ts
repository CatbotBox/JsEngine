import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {createSystems} from "./createSystems";
import {recreateSystems} from "./recreateSystems";

const TICK_MS = 16;
const RUNS_BEFORE_RECREATION = 3;

const createdNames: string[] = [];

abstract class CountingSystem extends System {
    public runs = 0;

    protected onCreate(): void {
        createdNames.push(this.constructor.name);
    }

    public onUpdate(): void {
        this.runs++;
    }
}

class FirstListedSystem extends CountingSystem {
}

class KeptSystem extends CountingSystem {
}

class SecondListedSystem extends CountingSystem {
}

class ListedGroup extends SystemGroup {
}

class GroupedListedSystem extends CountingSystem {
    protected override systemGroup() {
        return ListedGroup;
    }
}

class GroupedUnlistedSystem extends CountingSystem {
    protected override systemGroup() {
        return ListedGroup;
    }
}

class HelperSystem extends CountingSystem {
}

class HelperUserSystem extends CountingSystem {
    public helper: HelperSystem | undefined;

    protected override onCreate(): void {
        super.onCreate();
        this.helper = this.world.getOrCreateSystem(HelperSystem);
    }
}

class OrderedAfterKeptSystem extends CountingSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [KeptSystem];
    }
}

function freshWorld(): World {
    createdNames.length = 0;
    return new World({platform: new MemoryPlatform()});
}

function updateOrderOf(world: World): string[] {
    const order: string[] = [];
    const visit = (group: SystemGroup, depth: number): void => {
        for (const system of group.systems) {
            order.push(`${depth} ${system.constructor.name}`);
            if (system instanceof SystemGroup) visit(system, depth + 1);
        }
    };
    visit(world.rootSystemGroup!, 0);
    return order;
}

function liveOf<T extends System>(world: World, ctor: SystemCtor<T>): T {
    return world.tryGetSystem(ctor)!;
}

describe("recreateSystems", () => {
    test("replaces each listed system with a new instance and leaves unlisted systems as they are", () => {
        const world = freshWorld();
        createSystems(world, [FirstListedSystem, KeptSystem, SecondListedSystem]);
        for (let tick = 0; tick < RUNS_BEFORE_RECREATION; tick++) world.step(TICK_MS);
        const kept = liveOf(world, KeptSystem);
        const first = liveOf(world, FirstListedSystem);
        createdNames.length = 0;

        recreateSystems(world, [FirstListedSystem, SecondListedSystem]);

        expect(createdNames).toEqual(["FirstListedSystem", "SecondListedSystem"]);
        expect(liveOf(world, FirstListedSystem)).not.toBe(first);
        expect(liveOf(world, FirstListedSystem).runs).toBe(0);
        expect(liveOf(world, KeptSystem)).toBe(kept);
        expect(kept.runs).toBe(RUNS_BEFORE_RECREATION);
    });

    test("makes the change it is given once the old systems are gone and before the new ones are there", () => {
        const world = freshWorld();
        createSystems(world, [FirstListedSystem, KeptSystem]);
        const seen: boolean[] = [];
        recreateSystems(world, [FirstListedSystem], () => seen.push(world.hasSystem(FirstListedSystem), world.hasSystem(KeptSystem)));
        expect([seen, world.hasSystem(FirstListedSystem)]).toEqual([[false, true], true]);
    });

    test("keeps the update order when recreated systems share a group with kept ones", () => {
        const world = freshWorld();
        createSystems(world, [FirstListedSystem, KeptSystem, SecondListedSystem, OrderedAfterKeptSystem]);
        const before = updateOrderOf(world);

        recreateSystems(world, [FirstListedSystem, SecondListedSystem, OrderedAfterKeptSystem]);

        expect(updateOrderOf(world)).toEqual(before);
        world.step(TICK_MS);
        expect([FirstListedSystem, KeptSystem, SecondListedSystem, OrderedAfterKeptSystem].map(ctor => liveOf(world, ctor).runs)).toEqual([1, 1, 1, 1]);
    });

    test("recreates a listed group with all of its members, listed or not, in the same order", () => {
        const world = freshWorld();
        createSystems(world, [GroupedUnlistedSystem, ListedGroup, GroupedListedSystem, KeptSystem]);
        const before = updateOrderOf(world);
        const unlisted = liveOf(world, GroupedUnlistedSystem);
        createdNames.length = 0;

        recreateSystems(world, [ListedGroup, GroupedListedSystem]);

        expect(createdNames).toEqual(["GroupedUnlistedSystem", "GroupedListedSystem"]);
        expect(liveOf(world, GroupedUnlistedSystem)).not.toBe(unlisted);
        expect(liveOf(world, ListedGroup).systems).toEqual([liveOf(world, GroupedUnlistedSystem), liveOf(world, GroupedListedSystem)]);
        expect(updateOrderOf(world)).toEqual(before);
    });

    test("removes every listed system before creating any, so one made in another's onCreate is new and made once", () => {
        const world = freshWorld();
        createSystems(world, [HelperUserSystem, HelperSystem]);
        createdNames.length = 0;

        recreateSystems(world, [HelperSystem, HelperUserSystem]);

        expect(createdNames).toEqual(["HelperUserSystem", "HelperSystem"]);
        expect(liveOf(world, HelperUserSystem).helper).toBe(liveOf(world, HelperSystem));
    });

    test("creates no listed system that was missing, and a disabled one comes back enabled", () => {
        const world = freshWorld();
        createSystems(world, [FirstListedSystem]);
        liveOf(world, FirstListedSystem).enabled = false;
        createdNames.length = 0;

        recreateSystems(world, [FirstListedSystem, SecondListedSystem, FirstListedSystem]);

        expect(createdNames).toEqual(["FirstListedSystem"]);
        expect(world.hasSystem(SecondListedSystem)).toBe(false);
        expect(liveOf(world, FirstListedSystem).enabled).toBe(true);
    });
});

import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {World} from "./world";

class OrderedGroup extends SystemGroup {
    public get updateOrder(): readonly System[] {
        return this.order;
    }
}

class OtherGroup extends SystemGroup {
}

abstract class OrderedSystem extends System {
    protected override systemGroup(): SystemCtor<SystemGroup> {
        return OrderedGroup;
    }

    public onUpdate(): void {
    }
}

class FirstSystem extends OrderedSystem {
}

class SecondSystem extends OrderedSystem {
}

class RunsAfterSecondSystem extends OrderedSystem {
    public override updateAfter(): readonly SystemCtor<System>[] {
        return [SecondSystem];
    }
}

class RunsBeforeFirstSystem extends OrderedSystem {
    public override updateBefore(): readonly SystemCtor<System>[] {
        return [FirstSystem];
    }
}

class LastSystem extends OrderedSystem {
    public override updateLast(): boolean {
        return true;
    }
}

class LastBeforeLastSystem extends LastSystem {
    public override updateBefore(): readonly SystemCtor<System>[] {
        return [LastSystem];
    }
}

class RunsAfterLastSystem extends OrderedSystem {
    public override updateAfter(): readonly SystemCtor<System>[] {
        return [LastSystem];
    }
}

class CycleASystem extends OrderedSystem {
    public override updateAfter(): readonly SystemCtor<System>[] {
        return [CycleCSystem];
    }
}

class CycleBSystem extends OrderedSystem {
    public override updateAfter(): readonly SystemCtor<System>[] {
        return [CycleASystem];
    }
}

class CycleCSystem extends OrderedSystem {
    public override updateAfter(): readonly SystemCtor<System>[] {
        return [CycleBSystem];
    }
}

class SelfOrderedSystem extends OrderedSystem {
    public override updateBefore(): readonly SystemCtor<System>[] {
        return [SelfOrderedSystem];
    }
}

class CrossGroupSystem extends OrderedSystem {
    public override updateAfter(): readonly SystemCtor<System>[] {
        return [OtherGroupSystem];
    }
}

class OtherGroupSystem extends System {
    protected override systemGroup(): SystemCtor<SystemGroup> {
        return OtherGroup;
    }

    public onUpdate(): void {
    }
}

const CROSS_GROUP_ERROR = /CrossGroupSystem in OrderedGroup is ordered against OtherGroupSystem in OtherGroup/;

function worldWith(systems: readonly SystemCtor<System>[]): World {
    const world = new World({platform: new MemoryPlatform()});
    for (const system of systems) world.createSystem(system);
    return world;
}

function orderedNames(world: World): string[] {
    return world.tryGetSystem(OrderedGroup)!.systems.map(system => system.constructor.name);
}

describe("system order edges", () => {
    test("updateAfter moves a system behind the system it names", () => {
        const world = worldWith([RunsAfterSecondSystem, FirstSystem, SecondSystem]);
        expect(orderedNames(world)).toEqual(["FirstSystem", "SecondSystem", "RunsAfterSecondSystem"]);
    });

    test("updateBefore moves a system ahead of the system it names", () => {
        const world = worldWith([FirstSystem, RunsBeforeFirstSystem]);
        expect(orderedNames(world)).toEqual(["RunsBeforeFirstSystem", "FirstSystem"]);
    });

    test("among systems ready to run the earliest registered goes first", () => {
        const world = worldWith([FirstSystem, SecondSystem, RunsBeforeFirstSystem]);
        expect(orderedNames(world)).toEqual(["SecondSystem", "RunsBeforeFirstSystem", "FirstSystem"]);
    });

    test("systems without edges keep registration order", () => {
        const world = worldWith([SecondSystem, FirstSystem]);
        expect(orderedNames(world)).toEqual(["SecondSystem", "FirstSystem"]);
    });

    test("an edge to an absent system is ignored until that system is created", () => {
        const world = worldWith([RunsAfterSecondSystem, FirstSystem]);
        expect(orderedNames(world)).toEqual(["RunsAfterSecondSystem", "FirstSystem"]);
        world.createSystem(SecondSystem);
        expect(orderedNames(world)).toEqual(["FirstSystem", "SecondSystem", "RunsAfterSecondSystem"]);
    });

    test("a system that updates last stays behind every member, also behind the ones created later or held back by an edge", () => {
        const world = worldWith([LastSystem, FirstSystem, RunsAfterSecondSystem]);
        expect(orderedNames(world)).toEqual(["FirstSystem", "RunsAfterSecondSystem", "LastSystem"]);
        world.createSystem(SecondSystem);
        expect(orderedNames(world)).toEqual(["FirstSystem", "SecondSystem", "RunsAfterSecondSystem", "LastSystem"]);
    });

    test("systems that update last follow their own edges, then registration order", () => {
        const world = worldWith([LastSystem, LastBeforeLastSystem, FirstSystem]);
        expect(orderedNames(world)).toEqual(["FirstSystem", "LastBeforeLastSystem", "LastSystem"]);
    });

    test("a system ordered after one that updates last throws", () => {
        const world = worldWith([LastSystem]);
        expect(() => world.createSystem(RunsAfterLastSystem)).toThrow("System order cycle in OrderedGroup: LastSystem -> RunsAfterLastSystem -> LastSystem");
    });

    test("a cycle throws naming the systems on it and leaves the group unchanged", () => {
        const world = worldWith([CycleASystem, CycleBSystem]);
        expect(() => world.createSystem(CycleCSystem)).toThrow("System order cycle in OrderedGroup: CycleASystem -> CycleBSystem -> CycleCSystem -> CycleASystem");
        expect(orderedNames(world)).toEqual(["CycleASystem", "CycleBSystem"]);
    });

    test("a system ordered against itself throws", () => {
        const world = worldWith([]);
        expect(() => world.createSystem(SelfOrderedSystem)).toThrow("System order cycle in OrderedGroup: SelfOrderedSystem -> SelfOrderedSystem");
    });

    test("an edge into another group throws when the naming system joins last", () => {
        const world = worldWith([OtherGroupSystem]);
        expect(() => world.createSystem(CrossGroupSystem)).toThrow(CROSS_GROUP_ERROR);
    });

    test("an edge into another group throws when the named system joins last", () => {
        const world = worldWith([CrossGroupSystem]);
        expect(() => world.createSystem(OtherGroupSystem)).toThrow(CROSS_GROUP_ERROR);
    });

    test("removing a system re-resolves the remaining members", () => {
        const world = worldWith([RunsAfterSecondSystem, FirstSystem, SecondSystem]);
        world.removeSystem(SecondSystem);
        expect(orderedNames(world)).toEqual(["RunsAfterSecondSystem", "FirstSystem"]);
    });

    test("a system created now joins the update order at its resolved position", () => {
        const world = worldWith([FirstSystem]);
        const group = world.tryGetSystem(OrderedGroup)!;
        group.update();
        world.createSystemNow(RunsBeforeFirstSystem);
        expect(group.updateOrder.map(system => system.constructor.name)).toEqual(["RunsBeforeFirstSystem", "FirstSystem"]);
    });
});

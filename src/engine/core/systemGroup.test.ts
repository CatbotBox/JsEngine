import {beforeEach, describe, expect, test} from "../testing/harness";
import type {World} from "./world";
import type {EntityManager} from "./entityManager";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {FRAME_MS, Lens, loggedWorld, Marker, Position, probe, probeGroup} from "./runningListTestFixtures";

type LifecycleCounts = Map<string, {disabled: number, destroyed: number}>;

function countLifecycle(counts: LifecycleCounts, name: string, event: "disabled" | "destroyed"): void {
    const entry = counts.get(name) ?? {disabled: 0, destroyed: 0};
    entry[event]++;
    counts.set(name, entry);
}

function recordingGroup(counts: LifecycleCounts, name: string): SystemCtor<SystemGroup> {
    return class extends SystemGroup {
        override onDisable(): void {
            countLifecycle(counts, name, "disabled");
            super.onDisable();
        }

        protected override onDestroy(): void {
            countLifecycle(counts, name, "destroyed");
        }
    };
}

function recordingSystemIn(group: SystemCtor<SystemGroup> | undefined, counts: LifecycleCounts, name: string): SystemCtor<System> {
    return class extends System {
        override systemGroup() {
            return group;
        }

        onUpdate() {
        }

        override onDisable(): void {
            countLifecycle(counts, name, "disabled");
        }

        protected override onDestroy(): void {
            countLifecycle(counts, name, "destroyed");
        }
    };
}

const CHILDREN_PER_GROUP = 5;
const ONCE = {disabled: 1, destroyed: 1};

function childNames(prefix: string): string[] {
    return Array.from({length: CHILDREN_PER_GROUP}, (_, i) => prefix + i);
}

class InspectableGroup extends SystemGroup {
    public get updateOrder(): readonly System[] {
        return this.order;
    }

    public get walkedSystems(): readonly System[] {
        return this.runningList.systems;
    }
}

function expectNoLongerReferenced(group: InspectableGroup, system: System): void {
    expect(group.systems.includes(system)).toBe(false);
    expect(group.updateOrder.includes(system)).toBe(false);
    expect(group.walkedSystems.includes(system)).toBe(false);
}

let world: World;
let em: EntityManager;
let log: string[];
let stepLog: () => string[];
let simulationLog: () => string[];

beforeEach(() => {
    ({world, em, log, stepLog, simulationLog} = loggedWorld());
});

function countBoundaries(): () => number {
    let boundaries = 0;
    world.presentationBarriers.listenAtSystemBoundaries(() => boundaries++);
    return () => {
        const counted = boundaries;
        boundaries = 0;
        return counted;
    };
}

function runningCount(group: SystemGroup): number {
    return group.systems.filter(system => system.enabled && system.requirementsMet).length;
}

describe("SystemGroup lifecycle", () => {
    test("destroying a group destroys every child and disables each one once", () => {
        const counts: LifecycleCounts = new Map();
        const groupCtor = recordingGroup(counts, "group");
        const childCtors = childNames("child").map(name => recordingSystemIn(groupCtor, counts, name));
        for (const ctor of childCtors) world.getOrCreateSystem(ctor);
        const group = world.tryGetSystem(groupCtor)!;
        expect(group.systems.length).toBe(CHILDREN_PER_GROUP);

        group.destroy();

        expect(group.systems.length).toBe(0);
        for (const ctor of childCtors) expect(world.hasSystem(ctor)).toBe(false);
        expect(world.hasSystem(groupCtor)).toBe(false);
        for (const name of [...childNames("child"), "group"]) expect(counts.get(name)).toEqual(ONCE);
    });

    test("world.stop destroys every system in every group once and leaves the world without systems", () => {
        const counts: LifecycleCounts = new Map();
        const groupCtor = recordingGroup(counts, "group");
        for (const name of childNames("nested")) world.getOrCreateSystem(recordingSystemIn(groupCtor, counts, name));
        for (const name of childNames("root")) world.getOrCreateSystem(recordingSystemIn(undefined, counts, name));

        world.stop();

        for (const name of [...childNames("nested"), ...childNames("root"), "group"]) expect(counts.get(name)).toEqual(ONCE);
        expect(world.systemCount).toBe(0);
    });

    test("children of a disabled group are not disabled a second time when the world stops", () => {
        const counts: LifecycleCounts = new Map();
        const groupCtor = recordingGroup(counts, "group");
        for (const name of childNames("child")) world.getOrCreateSystem(recordingSystemIn(groupCtor, counts, name));
        world.tryGetSystem(groupCtor)!.enabled = false;

        world.stop();

        for (const name of [...childNames("child"), "group"]) expect(counts.get(name)).toEqual(ONCE);
    });

    test("disabling a group does not disable a child that is already off", () => {
        const counts: LifecycleCounts = new Map();
        const groupCtor = recordingGroup(counts, "group");
        const childCtor = recordingSystemIn(groupCtor, counts, "child");
        world.getOrCreateSystem(childCtor).enabled = false;

        world.tryGetSystem(groupCtor)!.enabled = false;

        expect(counts.get("child")!.disabled).toBe(1);
    });

    test("a child toggled inside a disabled group gets no callbacks until the group is enabled", () => {
        const enables: string[] = [];
        const groupCtor = class extends SystemGroup {
        };
        const childCtor = class extends System {
            override systemGroup() {
                return groupCtor;
            }

            onUpdate() {
            }

            override onEnable(): void {
                enables.push("enabled");
            }

            override onDisable(): void {
                enables.push("disabled");
            }
        };
        const child = world.getOrCreateSystem(childCtor);
        const group = world.tryGetSystem(groupCtor)!;
        group.enabled = false;
        enables.length = 0;

        child.enabled = false;
        child.enabled = true;
        expect(enables).toEqual([]);

        group.enabled = true;
        expect(enables).toEqual(["enabled"]);
    });
});

describe("SystemGroup.addSystem and removeSystem", () => {
    test("a system made by addSystem runs in the group until removeSystem destroys it", () => {
        const added = probe(log, "added", {group: () => InspectableGroup});
        const group = world.getOrCreateSystem(InspectableGroup);
        group.addSystem(added);
        const system = world.tryGetSystem(added)!;
        expect(group.systems.includes(system)).toBe(true);
        expect(stepLog().includes("added")).toBe(true);

        group.removeSystem(added);
        expect(stepLog()).toEqual([]);
        expectNoLongerReferenced(group, system);
        expect(world.hasSystem(added)).toBe(false);
    });

    test("removeSystem refuses a system the world does not have", () => {
        expect(() => world.getOrCreateSystem(InspectableGroup).removeSystem(probe(log, "missing"))).toThrow("doesnt exist in world");
    });
});

describe("running list: groups", () => {
    test("a disabled group keeps its children's state, is not updated, and resumes with them", () => {
        const Group = probeGroup(log, "group");
        world.createSystem(probe(log, "before"));
        const requirer = world.createSystem(probe(log, "requirer", {group: () => Group, all: [[Position]]}));
        const plain = world.createSystem(probe(log, "plain", {group: () => Group}));
        const group = world.tryGetSystem(Group)!;
        expect(stepLog()).toEqual(["before", "group", "plain"]);

        group.enabled = false;
        expect(stepLog()).toEqual(["before"]);
        em.createEntity("p", [new Position()]);
        plain.enabled = false;
        expect(requirer.requirementsMet).toBe(true);
        expect(stepLog()).toEqual(["before"]);

        group.enabled = true;
        expect(stepLog()).toEqual(["before", "group", "requirer"]);
        plain.enabled = true;
        expect(stepLog()).toEqual(["before", "group", "requirer", "plain"]);
    });

    test("a system destroyed inside a disabled group leaves the group's update order and walk at once", () => {
        const kept = world.createSystem(probe(log, "kept", {group: () => InspectableGroup}));
        const destroyedCtor = probe(log, "destroyed", {group: () => InspectableGroup});
        const destroyed = world.createSystem(destroyedCtor);
        const group = world.tryGetSystem(InspectableGroup)!;
        expect(stepLog()).toEqual(["kept", "destroyed"]);

        group.enabled = false;
        world.removeSystem(destroyedCtor);
        expectNoLongerReferenced(group, destroyed);
        expect(group.updateOrder.includes(kept)).toBe(true);

        group.enabled = true;
        expect(stepLog()).toEqual(["kept"]);
    });

    test("a system destroyed during its group's walk leaves the group's update order when the walk ends", () => {
        const destroyedCtor = probe(log, "destroyed", {group: () => InspectableGroup});
        const destroyed = world.createSystem(destroyedCtor);
        world.createSystem(probe(log, "destroyer", {
            group: () => InspectableGroup,
            run: current => {
                if (!current.hasSystem(destroyedCtor)) return;
                current.removeSystem(destroyedCtor);
                current.tryGetSystem(InspectableGroup)!.enabled = false;
            },
        }));
        world.createSystem(probe(log, "next", {group: () => InspectableGroup}));
        const group = world.tryGetSystem(InspectableGroup)!;

        expect(stepLog()).toEqual(["destroyed", "destroyer", "next"]);
        expectNoLongerReferenced(group, destroyed);
    });

    test("a group whose camera-like requirement is empty leaves its parent's walk and pays no boundary", () => {
        const Outer = probeGroup(log, "outer");
        const Render = probeGroup(log, "render", {group: () => Outer, all: [[Lens]]});
        world.createSystem(probe(log, "drawn", {group: () => Render}));
        world.createSystem(probe(log, "sibling", {group: () => Outer}));
        const render = world.tryGetSystem(Render)!;
        const boundaries = countBoundaries();
        const rootRunning = runningCount(world.rootSystemGroup!);

        expect(render.requirementsMet).toBe(false);
        expect(simulationLog()).toEqual(["outer", "sibling"]);
        expect(boundaries()).toBe(rootRunning - 1);

        em.createEntity("lens", [new Lens()]);
        expect(simulationLog()).toEqual(["outer", "render", "drawn", "sibling"]);
        expect(boundaries()).toBe(rootRunning - 1 + 1);
    });

    test("atSystemBoundary runs once between each pair of systems that run, never for idle ones", () => {
        const A = probe(log, "a");
        const IdleRoot = probe(log, "idle root", {after: () => [A], all: [[Marker]]});
        const Group = probeGroup(log, "group", {after: () => [A, IdleRoot]});
        world.createSystem(A);
        world.createSystem(IdleRoot);
        world.createSystem(probe(log, "x", {group: () => Group}));
        world.createSystem(probe(log, "idle child", {group: () => Group, any: [[Marker]]}));
        world.createSystem(probe(log, "y", {group: () => Group}));
        world.createSystem(probe(log, "z", {group: () => Group}));
        const boundaries = countBoundaries();
        const rootRunning = runningCount(world.rootSystemGroup!);
        const groupRunning = 3;

        expect(simulationLog()).toEqual(["a", "group", "x", "y", "z"]);
        expect(boundaries()).toBe(rootRunning - 1 + groupRunning - 1);
    });

    test("updating a group from inside its own walk throws and the group still walks afterwards", () => {
        const Group = probeGroup(log, "group");
        let reenter = true;
        world.createSystem(probe(log, "reentrant", {
            group: () => Group,
            run: current => {
                if (reenter) current.tryGetSystem(Group)!.update();
            },
        }));
        expect(() => world.step(FRAME_MS)).toThrow(/updated again while it was updating its systems/);
        reenter = false;
        expect(stepLog()).toEqual(["group", "reentrant"]);
    });
});

import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component, Resource, System, SystemGroup, World} from "./index";
import type {ComponentCtor, EntityQuery, ResourceAccess, SystemCtor} from "./index";
import {QueryAccessRecorder} from "./systemIntrospection";
import {systemsNotSeenRunning, systemsWithUndeclaredResources, unorderedSystems} from "./unorderedSystems";

class Heat extends Component {
    public degrees = 0;
}

class Tag extends Component {
}

class Other extends Component {
}

class Score extends Resource {
}

class Weather extends Resource {
}

type Types = readonly ComponentCtor<Component>[];
type Orders = () => readonly SystemCtor<System>[];
type Uses = (query: EntityQuery) => void;

const reads: Uses = query => query.stream({read: {heat: Heat}}).forEach(() => undefined);
const writes: Uses = query => query.stream({write: {heat: Heat}}).forEach(() => undefined);
const readsTheOnlyOne: Uses = query => query.tryGetSingleton({heat: Heat});
const UNSTATED: Orders = () => [];

interface UserOptions {
    readonly on?: Types;
    readonly after?: Orders;
    readonly before?: Orders;
    readonly last?: boolean;
    readonly group?: SystemCtor<SystemGroup>;
    readonly access?: ResourceAccess;
}

function user(uses: Uses, {on = [Heat], after = UNSTATED, before = UNSTATED, last = false, group, access}: UserOptions = {}): SystemCtor<System> {
    return class extends System {
        private readonly rows = this.createEntityQuery(on) as unknown as EntityQuery;

        protected override systemGroup() {
            return group;
        }

        protected override onCreate(): void {
            this.declaredResources = access;
        }

        public override updateAfter() {
            return after();
        }

        public override updateBefore() {
            return before();
        }

        public override updateLast(): boolean {
            return last;
        }

        public onUpdate(): void {
            uses(this.rows);
        }
    };
}

function foundIn(systems: Readonly<Record<string, SystemCtor<System>>>, entities: readonly Component[][] = [[new Heat()]]): string[] {
    const world = new World({platform: new MemoryPlatform()}), names = new Map<unknown, string>(), recorder = new QueryAccessRecorder(world);
    for (const components of entities) world.entityManager.createEntity("e", components);
    for (const [name, ctor] of Object.entries(systems)) {
        names.set(ctor, name);
        world.getOrCreateSystem(ctor);
    }
    recorder.attach();
    try {
        world.step();
    } finally {
        recorder.detach();
    }
    const nameOf = (system: System): string => names.get(system.constructor)!;
    return unorderedSystems(world, recorder).map(({first, second, shared}) =>
        `${nameOf(first)} ${nameOf(second)}: ${shared.map(({type, firstWrites, secondWrites}) => `${type.ctor.name} ${firstWrites ? "written" : "read"} ${secondWrites ? "written" : "read"}`).join()}`);
}

function resourceUser(access: ResourceAccess | undefined, options: UserOptions = {}, uses: Uses = reads): SystemCtor<System> {
    return user(uses, {...options, access});
}

function queryless(access: ResourceAccess): SystemCtor<System> {
    return class extends System {
        protected override onCreate(): void {
            this.declaredResources = access;
        }

        public onUpdate(): void {
        }
    };
}

function resourcesIn(systems: Readonly<Record<string, SystemCtor<System>>>): string[] {
    const world = new World({platform: new MemoryPlatform()}), names = new Map<unknown, string>(), recorder = new QueryAccessRecorder(world);
    world.entityManager.createEntity("e", [new Heat()]);
    for (const [name, ctor] of Object.entries(systems)) {
        names.set(ctor, name);
        world.getOrCreateSystem(ctor);
    }
    recorder.attach();
    try {
        world.step();
    } finally {
        recorder.detach();
    }
    return unorderedSystems(world, recorder).map(({first, second, sharedResources}) =>
        `${names.get(first.constructor)} ${names.get(second.constructor)}: ${sharedResources.map(({type, firstWrites, secondWrites}) => `${type.name} ${firstWrites ? "written" : "read"} ${secondWrites ? "written" : "read"}`).join()}`);
}

describe("unorderedSystems with declared resources", () => {
    const READS: ResourceAccess = {reads: [Score]}, WRITES: ResourceAccess = {writes: [Score]};

    test("two systems that declare the same resource are listed when one writes it, until their order is stated", () => {
        const writer = resourceUser(WRITES);
        expect(resourcesIn({writer, reader: resourceUser(READS)})).toEqual(["writer reader: Score written read"]);
        expect(resourcesIn({reader: resourceUser(READS), writer, other: resourceUser(WRITES, {after: () => [writer]})})).toEqual(["reader writer: Score read written", "reader other: Score read written"]);
        expect(resourcesIn({writer, reader: resourceUser(READS, {after: () => [writer]})})).toEqual([]);
    });

    test("two readers, and a writer of another resource, are left out", () => {
        expect(resourcesIn({reader: resourceUser(READS), other: resourceUser(READS), weather: resourceUser({writes: [Weather]})})).toEqual([]);
    });

    test("a system that declares nothing is never guessed at, one that did not run its queries does not count yet, and one without queries does", () => {
        expect(resourcesIn({writer: resourceUser(WRITES), silent: resourceUser(undefined)})).toEqual([]);
        expect(resourcesIn({writer: resourceUser(WRITES), idle: resourceUser(READS, {}, () => undefined)})).toEqual([]);
        expect(resourcesIn({writer: queryless(WRITES), reader: resourceUser(READS)})).toEqual(["writer reader: Score written read"]);
    });

    test("a group stands for the resources of everything in it", () => {
        class Inner extends SystemGroup {
        }
        expect(resourcesIn({Inner, writer: resourceUser(WRITES, {group: Inner}), reader: resourceUser(READS)})).toEqual(["Inner reader: Score written read"]);
    });

    test("systems that declare nothing, or only a part, are named as not checked", () => {
        const world = new World({platform: new MemoryPlatform()});
        const [whole, part, none] = [resourceUser(READS), resourceUser({...READS, isPartial: true}), resourceUser(undefined)].map(ctor => world.getOrCreateSystem(ctor));
        const undeclared = systemsWithUndeclaredResources(world);
        expect([whole, part, none].map(system => undeclared.includes(system))).toEqual([false, true, true]);
    });
});

describe("unorderedSystems", () => {
    test("two systems on the same component are listed in today's order when one writes and nothing states their order", () => {
        expect(foundIn({reader: user(reads), writer: user(writes)})).toEqual(["reader writer: Heat read written"]);
        expect(foundIn({writer: user(writes), other: user(writes)})).toEqual(["writer other: Heat written written"]);
        expect(foundIn({writer: user(writes), single: user(readsTheOnlyOne)})).toEqual(["writer single: Heat written read"]);
        expect(foundIn({reader: user(reads), other: user(reads)})).toEqual([]);
    });

    test("an order counts when it is stated from either side, through a third system or with updateLast", () => {
        const writer = user(writes), between = user(() => undefined, {after: () => [writer]});
        expect(foundIn({writer, reader: user(reads, {after: () => [writer]})})).toEqual([]);
        const reader = user(reads);
        expect(foundIn({writer: user(writes, {before: () => [reader]}), reader})).toEqual([]);
        expect(foundIn({writer, between, reader: user(reads, {after: () => [between]})})).toEqual([]);
        expect(foundIn({writer, reader: user(reads, {last: true})})).toEqual([]);
    });

    test("systems that never meet on an entity are left out", () => {
        const systems = {tagged: user(writes, {on: [Heat, Tag]}), other: user(writes, {on: [Heat, Other]})};
        expect(foundIn(systems, [[new Heat(), new Tag()], [new Heat(), new Other()]])).toEqual([]);
        expect(foundIn(systems, [[new Heat(), new Tag(), new Other()]])).toEqual(["tagged other: Heat written written"]);
    });

    test("a set of components that an entity only passed through before any system ran is not a meeting", () => {
        const world = new World({platform: new MemoryPlatform()}), recorder = new QueryAccessRecorder(world), em = world.entityManager;
        world.getOrCreateSystem(user(writes, {on: [Heat, Tag]}));
        world.getOrCreateSystem(user(reads));
        const passing = em.createEntity("e", [new Heat(), new Tag()]);
        em.removeComponent(passing, Tag);
        const stepRecorded = (): number => {
            recorder.attach();
            try {
                world.step();
            } finally {
                recorder.detach();
            }
            return unorderedSystems(world, recorder).length;
        };
        expect(stepRecorded()).toBe(0);
        em.addComponent(passing, new Tag());
        expect(stepRecorded()).toBe(1);
        em.destroyEntity(passing);
        expect(stepRecorded()).toBe(1);
    });

    test("a group stands for everything in it, and its own systems are compared too", () => {
        class Inner extends SystemGroup {
        }
        const systems = {Inner, writer: user(writes, {group: Inner}), other: user(writes, {group: Inner}), reader: user(reads)};
        expect(foundIn(systems)).toEqual(["Inner reader: Heat written read", "writer other: Heat written written"]);
    });

    test("a query counts for the system that runs it, not for the one that made it", () => {
        let lent: EntityQuery | undefined;
        const lender = user(query => {
            lent = query;
        });
        const borrower = user(() => reads(lent!), {after: () => [lender]});
        expect(foundIn({lender, writer: user(writes), borrower})).toEqual(["writer borrower: Heat written read"]);
    });

    test("systems whose queries never ran are named, so the list can say what it did not look at", () => {
        const world = new World({platform: new MemoryPlatform()}), idle = user(() => undefined), recorder = new QueryAccessRecorder(world);
        world.getOrCreateSystem(idle);
        world.getOrCreateSystem(user(reads));
        recorder.attach();
        world.step();
        recorder.detach();
        expect(systemsNotSeenRunning(world, recorder).filter(system => system instanceof idle).length).toBe(1);
        expect(systemsNotSeenRunning(world, recorder).filter(system => system.ownedQueries.length > 0).length).toBe(systemsNotSeenRunning(world, recorder).length);
    });
});

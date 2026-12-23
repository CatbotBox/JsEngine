import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component, System, SystemGroup, World} from "./index";
import type {ComponentCtor, EntityQuery, SystemCtor} from "./index";
import {QueryAccessRecorder} from "./systemIntrospection";
import {systemsNotSeenRunning, unorderedSystems} from "./unorderedSystems";

class Heat extends Component {
    public degrees = 0;
}

class Tag extends Component {
}

class Other extends Component {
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
}

function user(uses: Uses, {on = [Heat], after = UNSTATED, before = UNSTATED, last = false, group}: UserOptions = {}): SystemCtor<System> {
    return class extends System {
        private readonly rows = this.createEntityQuery(on) as unknown as EntityQuery;

        protected override systemGroup() {
            return group;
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

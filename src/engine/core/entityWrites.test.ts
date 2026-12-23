import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {ComponentCtor} from "./component";
import type {EntityManager} from "./entityManager";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import type {EntityWriteOptions} from "./entityWriteOptions";
import type {Entity} from "./entity";
import {Parent} from "../translation/parent";
import {Children} from "../translation/children";
import {DISABLED, Position, Tag, Velocity} from "./coreTestFixtures";

class Leaf extends Component {
}

class Middle extends Component {
    static readonly requires = [Leaf];

    constructor(public x = 0) {
        super();
    }
}

class Top extends Component {
    static readonly requires = [Middle];
}

let companionCalls: string[] = [];

class LoggedA extends Component {
    constructor(public x = 0) {
        super();
    }

    static addCompanions(entity: Entity, component: LoggedA): void {
        companionCalls.push(`A${component.x}`);
    }
}

class LoggedB extends Component {
    static readonly requires = [Leaf];

    static addCompanions(entity: Entity, component: LoggedB, writer: EntityWriteOptions): void {
        const leafPlaced = writer instanceof EntityCommandBuffer ? writer.hasPendingWrite(entity, Leaf) : em.hasComponent(entity, Leaf);
        companionCalls.push(leafPlaced ? "B with leaf" : "B without leaf");
    }
}

type Write = <T>(record: (writer: EntityWriteOptions) => T) => T;

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
    companionCalls = [];
});

const direct: Write = record => record(em);

const buffered: Write = record => {
    const buffer = new EntityCommandBuffer();
    const recorded = record(buffer);
    buffer.playback(em);
    return recorded;
};

function xOf(entity: Entity, type: ComponentCtor<Component & {x: number}>): number | undefined {
    return em.getComponent<Component & {x: number}>(entity, type)?.x;
}

function held(entity: Entity, types: readonly ComponentCtor<Component>[]): boolean[] {
    return types.map(type => em.hasComponent(entity, type));
}

for (const [path, write] of [["the entity manager", direct], ["a played back command buffer", buffered]] as const) {
    describe(`entity writes through ${path}`, () => {
        test("createEntity gives the entity its name and components, keeping the first of a repeated type, and adds companions once each in list order", () => {
            const bare = write(writer => writer.createEntity("bare"));
            const e = write(writer => writer.createEntity("full", [new LoggedB(), new LoggedA(1), new Position(2, 3), new LoggedA(9)]));
            expect([em.nameOf(bare), em.isEnabled(bare), em.hasComponent(bare, Position)]).toEqual(["bare", true, false]);
            expect([em.nameOf(e), em.isEnabled(e), xOf(e, LoggedA), xOf(e, Position)]).toEqual(["full", true, 1, 2]);
            expect(companionCalls).toEqual(["B with leaf", "A1"]);
        });

        test("addComponents adds only the types the entity lacks, in list order, and keeps its values and enabled state", () => {
            const e = em.createEntity("e", [new LoggedA(1), new Position(5)]);
            em.setEnabledState(e, DISABLED);
            companionCalls = [];
            write(writer => writer.addComponents(e, [new LoggedB(), new Tag(), new Position(7), new LoggedB()]));
            expect(held(e, [LoggedA, LoggedB, Tag, Leaf])).toEqual([true, true, true, true]);
            expect([xOf(e, LoggedA), xOf(e, Position), em.isEnabled(e)]).toEqual([1, 5, false]);
            expect(companionCalls).toEqual(["B with leaf"]);
        });

        test("addComponent keeps an instance the entity already has, setComponent replaces it and removeComponent drops only that type", () => {
            const e = em.createEntity("e", [new Position(1), new Velocity()]);
            write(writer => writer.addComponent(e, new Position(2)));
            expect(xOf(e, Position)).toBe(1);
            write(writer => writer.setComponent(e, new Position(3)));
            expect(xOf(e, Position)).toBe(3);
            write(writer => writer.removeComponent(e, Tag));
            write(writer => writer.removeComponent(e, Velocity));
            expect(held(e, [Position, Velocity])).toEqual([true, false]);
            expect(xOf(e, Position)).toBe(3);
        });

        test("requires bring their own requires, and keep a companion the entity has or gets in the same call", () => {
            const alone = write(writer => writer.createEntity("alone", [new Top()]));
            expect(held(alone, [Middle, Leaf])).toEqual([true, true]);
            const together = write(writer => writer.createEntity("together", [new Top(), new Middle(7)]));
            const existing = em.createEntity("existing", [new Middle(8)]);
            write(writer => writer.addComponent(existing, new Top()));
            expect([xOf(together, Middle), xOf(existing, Middle)]).toEqual([7, 8]);
        });

        test("replacing a component adds the companions of the replacement", () => {
            const [first, second] = [em.createEntity("first"), em.createEntity("second")];
            const child = em.createEntity("child", [new Parent(first), new LoggedA(1)]);
            write(writer => writer.setComponent(child, new LoggedA(2)));
            expect(companionCalls).toEqual(["A1", "A2"]);
            write(writer => writer.setComponent(child, new Parent(second)));
            expect([em.getComponent<Parent>(child, Parent)!.entity, em.hasComponent(second, Children)]).toEqual([second, true]);
        });
    });
}

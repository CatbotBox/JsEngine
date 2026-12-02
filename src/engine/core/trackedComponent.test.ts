import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import {trackComponent} from "./trackedComponent";
import type {EntityManager} from "./entityManager";
import {ComponentType} from "./componentType";
import {getOwner} from "./ownership";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {Position, Tag, Velocity} from "./coreTestFixtures";
import {types} from "util";

const isProxy = types.isProxy;

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("trackComponent", () => {
    test("property sets notify, reads do not", () => {
        let notified = 0;
        const p = trackComponent(new Position(1, 2), () => notified++);

        expect(p.x).toBe(1);
        expect(notified).toBe(0);

        p.x = 10;
        expect(notified).toBe(1);
        expect(p.x).toBe(10);
    });

    test("QUIRK: assigning the same value does not notify", () => {
        let notified = 0;
        const p = trackComponent(new Position(5, 5), () => notified++);
        p.x = 5;
        expect(notified).toBe(0);
    });

    test("mutation via a method IS tracked when the field is a normal property", () => {
        class Counter extends Component {
            private _n = 0;

            bump() {
                this._n++;
            }

            get n() {
                return this._n;
            }
        }

        let notified = 0;
        const c = trackComponent(new Counter(), () => notified++);
        c.bump();
        expect(c.n).toBe(1);
        expect(notified).toBe(1);
    });

    test("QUIRK: tracking is incompatible with #private fields — it throws", () => {
        class HardPrivate extends Component {
            #n = 0;

            bump() {
                this.#n++;
            }

            get n() {
                return this.#n;
            }
        }

        const c = trackComponent(new HardPrivate(), () => void 0);
        expect(() => c.bump()).toThrow(/private (field|member)/);
        expect(() => c.n).toThrow(/private (field|member)/);
    });
});

class Counter extends Component {
    public readonly counted: number[] = [];

    public count(value: number): void {
        this.counted.push(value);
        this.notifyChanged();
    }
}

describe("tracked handles survive structural changes", () => {
    test("a handle taken before an archetype move still marks its column", () => {
        const e = em.createEntity();
        em.addComponent(e, new Position(1, 2));
        const handle = em.getComponent<Position>(e, Position)!;

        em.addComponent(e, new Velocity(3, 4));

        const arch = getOwner(world, e)!;
        const column = arch.getColumn(ComponentType.of(Position))!;
        const before = column.lastChangeStamp;
        world.changeStamps.advance();

        handle.x = 99;

        expect(column.lastChangeStamp > before).toBe(true);
        expect(em.getComponent<Position>(e, Position)!.x).toBe(99);
    });

    test("notifyChanged through a tracked handle marks its column", () => {
        const e = em.createEntity();
        em.addComponent(e, new Counter());
        const handle = em.getComponent<Counter>(e, Counter)!;
        const column = getOwner(world, e)!.getColumn(ComponentType.of(Counter))!;
        const before = column.lastChangeStamp;
        world.changeStamps.advance();

        handle.count(1);

        expect(column.lastChangeStamp > before).toBe(true);
        expect(handle.counted).toEqual([1]);
    });

    test("components carried through a command-buffer move are not left wrapped", () => {
        const cbSystem = world.getOrCreateSystem(EntityCommandBufferSystem);

        const e = em.createEntity();
        em.addComponent(e, new Position(1, 2));

        cbSystem.getEntityCommandBuffer().addComponent(e, new Velocity(3, 4));
        cbSystem.update();
        cbSystem.getEntityCommandBuffer().addComponent(e, new Tag());
        cbSystem.update();

        const arch = getOwner(world, e)!;
        const stored = arch.getColumn(ComponentType.of(Position))!.get(0) as Position;
        expect(isProxy(stored)).toBe(false);
        expect(stored.x).toBe(1);
        expect(stored.y).toBe(2);
    });
});

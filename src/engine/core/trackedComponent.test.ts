import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import {trackComponent} from "./trackedComponent";
import type {EntityManager} from "./entityManager";
import {ComponentLookup} from "./componentLookup";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import {Position, rowsChangedSince, Velocity} from "./coreTestFixtures";
import {types} from "util";

const UNTRACKED = true;

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
});

describe("trackComponent", () => {
    test("changing a property notifies; reading it or assigning the same value does not", () => {
        let notified = 0;
        const p = trackComponent(new Position(1, 2), () => notified++);
        expect(p.x).toBe(1);
        p.x = 1;
        expect(notified).toBe(0);
        p.x = 10;
        expect([p.x, notified]).toEqual([10, 1]);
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

describe("tracked handles", () => {
    test("a handle taken before the entity changes archetype still wakes change filters", () => {
        const e = em.createEntity("e", [new Position(1, 2)]);
        const handle = em.getComponent<Position>(e, Position)!;
        em.addComponent(e, new Velocity(3, 4));

        const mark = world.changeStamps.advance();
        expect(rowsChangedSince(world, mark, [Position])).toEqual([]);
        handle.x = 99;

        expect(rowsChangedSince(world, mark, [Position])).toEqual([e]);
        expect(em.getComponent<Position>(e, Position)!.x).toBe(99);
    });

    test("notifyChanged through a tracked handle wakes change filters", () => {
        const e = em.createEntity("e", [new Counter()]);
        const mark = world.changeStamps.advance();
        em.getComponent<Counter>(e, Counter)!.count(1);
        expect(rowsChangedSince(world, mark, [Counter])).toEqual([e]);
    });

    test("components carried through a command buffer are stored unwrapped", () => {
        const buffer = new EntityCommandBuffer();
        const e = em.createEntity("e", [new Position(1, 2)]);
        buffer.addComponent(e, new Velocity(3, 4));
        buffer.playback(em);
        const stored = new ComponentLookup(world, Position).tryGetComponent(e, UNTRACKED)!;
        expect([types.isProxy(stored), stored.x, stored.y]).toEqual([false, 1, 2]);
    });
});

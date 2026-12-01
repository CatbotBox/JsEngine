import {beforeEach, describe, expect, test} from "../testing/harness";
import type {World} from "./world";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {Resource} from "./resource";
import type {ResourceCtor} from "./resource";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {DISABLED, ENABLED} from "./coreTestFixtures";
import {FIRST, loggedWorld, Marker, Position, probe, SECOND, Setup, THIRD, Velocity} from "./runningListTestFixtures";

let world: World;
let em: EntityManager;
let log: string[];
let stepLog: () => string[];

beforeEach(() => {
    ({world, em, log, stepLog} = loggedWorld());
});

describe("running list: enabled and requirements", () => {
    test("disabling a system takes it out of its group's walk and enabling puts it back in its place", () => {
        world.createSystem(probe(log, "a", {priority: FIRST}));
        const b = world.createSystem(probe(log, "b", {priority: SECOND}));
        world.createSystem(probe(log, "c", {priority: THIRD}));
        expect(stepLog()).toEqual(["a", "b", "c"]);

        b.enabled = false;
        expect(stepLog()).toEqual(["a", "c"]);
        expect(b.requirementsMet).toBe(true);

        b.enabled = true;
        expect(stepLog()).toEqual(["a", "b", "c"]);
    });

    test("a system idles while its requirement has no entity, after its last entity is destroyed, and resumes when one appears", () => {
        const requirer = world.createSystem(probe(log, "requirer", {all: [[Position]]}));
        expect(requirer.requirementsMet).toBe(false);
        expect(stepLog()).toEqual([]);

        const e = em.createEntity("e", [new Position()]);
        expect(requirer.requirementsMet).toBe(true);
        expect(stepLog()).toEqual(["requirer"]);

        em.destroyEntity(e);
        expect(requirer.requirementsMet).toBe(false);
        expect(stepLog()).toEqual([]);

        em.createEntity("again", [new Position()]);
        expect(stepLog()).toEqual(["requirer"]);
    });

    test("any-requirements need one occupied query, all-requirements need every one", () => {
        const anyRequirer = world.createSystem(probe(log, "any", {any: [[Position], [Velocity]]}));
        const allRequirer = world.createSystem(probe(log, "all", {all: [[Position], [Velocity]]}));
        const p = em.createEntity("p", [new Position()]);
        expect([anyRequirer.requirementsMet, allRequirer.requirementsMet]).toEqual([true, false]);
        em.createEntity("v", [new Velocity()]);
        expect([anyRequirer.requirementsMet, allRequirer.requirementsMet]).toEqual([true, true]);
        em.setEnabledState(p, DISABLED);
        expect([anyRequirer.requirementsMet, allRequirer.requirementsMet]).toEqual([true, false]);
        expect(stepLog()).toEqual(["any"]);
    });

    test("pruning an empty matching archetype keeps the system idle and it resumes on a new entity", () => {
        const requirer = world.createSystem(probe(log, "requirer", {all: [[Position]]}));
        em.destroyEntity(em.createEntity("e", [new Position(), new Velocity()]));
        expect(world.archetypes.prune()).toBeGreaterThan(0);
        expect(requirer.requirementsMet).toBe(false);
        expect(stepLog()).toEqual([]);

        em.createEntity("again", [new Position(), new Velocity()]);
        expect(stepLog()).toEqual(["requirer"]);
    });

    test("the same query required twice counts twice", () => {
        const twice = world.createSystem(class extends System {
            private readonly positions = this.createEntityQuery([Position]);

            protected override onCreate(): void {
                this.requireAllForUpdate(this.positions);
                this.requireAllForUpdate(this.positions);
                this.requireAnyForUpdate(this.positions);
                this.requireAnyForUpdate(this.positions);
            }

            onUpdate(): void {
                log.push("twice");
            }
        });
        expect(twice.requirementsMet).toBe(false);
        const e = em.createEntity("e", [new Position()]);
        expect(twice.requirementsMet).toBe(true);
        em.setEnabledState(e, DISABLED);
        expect(twice.requirementsMet).toBe(false);
        em.setEnabledState(e, ENABLED);
        expect(stepLog()).toEqual(["twice"]);
    });

    test("a requirement added during an update idles the system from that point", () => {
        let required = false;
        world.createSystem(class extends System {
            onUpdate(): void {
                log.push("late");
                if (required) return;
                required = true;
                this.requireAllForUpdate([Marker]);
            }
        });
        expect(stepLog()).toEqual(["late"]);
        expect(stepLog()).toEqual([]);
        em.createEntity("m", [new Marker()]);
        expect(stepLog()).toEqual(["late"]);
    });

    test("requiring a query created by another source throws and asks for the component types", () => {
        const worldQuery = new EntityQuery(world, [Position], [Velocity]);
        const other = world.createSystem(class extends System {
            public readonly markers = this.createEntityQuery([Marker]);

            onUpdate(): void {
            }
        });
        expect(() => world.createSystem(class extends System {
            protected override onCreate(): void {
                this.requireAllForUpdate(worldQuery);
            }

            onUpdate(): void {
            }
        })).toThrow(/requireAllForUpdate: the query \(include \[Position\], exclude \[Velocity\]\) was created by World, not by this system; pass its component types to requireAllForUpdate instead/);
        expect(() => world.createSystem(class extends System {
            protected override onCreate(): void {
                this.requireAnyForUpdate(other.markers);
            }

            onUpdate(): void {
            }
        })).toThrow(/requireAnyForUpdate: the query \(include \[Marker\], exclude \[\]\) was created by .*, not by this system/);
    });
});

class Tuning extends Resource {
}

function resourceRequirer(name: string, required: readonly ResourceCtor<Resource>[]): SystemCtor<System> {
    return class extends System {
        protected override onCreate(): void {
            for (const ctor of required) this.requireResourceForUpdate(ctor);
        }

        onUpdate(): void {
            log.push(name);
        }
    };
}

describe("running list: resource requirements", () => {
    test("a system idles while a required resource is missing and resumes when it is inserted", () => {
        const requirer = world.createSystem(resourceRequirer("requirer", [Setup, Tuning]));
        expect(requirer.requirementsMet).toBe(false);
        expect(stepLog()).toEqual([]);

        world.resources.insert(new Setup());
        expect(stepLog()).toEqual([]);
        world.resources.getOrCreate(Tuning);
        expect(stepLog()).toEqual(["requirer"]);

        world.resources.insert(new Setup());
        expect(stepLog()).toEqual(["requirer"]);
        world.resources.remove(Setup);
        expect(requirer.requirementsMet).toBe(false);
        expect(stepLog()).toEqual([]);
        world.resources.insert(new Setup());
        expect(stepLog()).toEqual(["requirer"]);
    });

    test("a resource present at registration counts as satisfied, and one required twice counts twice", () => {
        world.resources.insert(new Setup());
        const requirer = world.createSystem(resourceRequirer("requirer", [Setup, Setup]));
        expect(stepLog()).toEqual(["requirer"]);
        world.resources.remove(Setup);
        expect(requirer.requirementsMet).toBe(false);
        world.resources.insert(new Setup());
        expect(requirer.requirementsMet).toBe(true);
    });

    test("a destroyed system stops listening to its required resources", () => {
        const ctor = resourceRequirer("requirer", [Setup, Tuning]);
        const requirer = world.createSystem(ctor);
        expect(world.resources.listenerCount(Setup)).toBe(1);
        world.removeSystem(ctor);
        expect(world.resources.listenerCount(Setup)).toBe(0);
        expect(world.resources.listenerCount(Tuning)).toBe(0);
        world.resources.insert(new Setup());
        world.resources.remove(Setup);
        expect(requirer.requirementsMet).toBe(true);
    });

    test("a resource inserted by an earlier system wakes a later one in the same pass", () => {
        world.createSystem(probe(log, "loader", {priority: FIRST, run: current => current.resources.getOrCreate(Setup)}));
        world.createSystem(class extends System {
            override priority(): number {
                return SECOND;
            }

            protected override onCreate(): void {
                this.requireResourceForUpdate(Setup);
            }

            onUpdate(): void {
                log.push("needs setup");
            }
        });
        expect(stepLog()).toEqual(["loader", "needs setup"]);
    });
});

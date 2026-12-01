import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import type {ComponentCtor} from "./component";
import type {Entity} from "./entity";
import type {EntityManager} from "./entityManager";
import {EntityQuery} from "./entityQuery";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import type {EntityCommandBuffer} from "./entityCommandBuffer";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {PresentationSystemGroup} from "./presentationSystemGroup";
import {RootSystemGroup} from "./rootSystemGroup";
import {Mulberry32Random} from "../math/randomSource";
import type {RandomSource} from "../math/randomSource";
import {DISABLED, ENABLED} from "./coreTestFixtures";
import {FIRST, FOURTH, FRAME_MS, loggedWorld, Marker, Position, probe, rootProbe, SECOND, THIRD, Velocity} from "./runningListTestFixtures";
import type {GroupCtor, Types} from "./runningListTestFixtures";

const SAME_PRIORITY = 5;
const MIDDLE_PRIORITY = 5;
const BEFORE_MIDDLE_PRIORITY = 1;
const AFTER_MIDDLE_PRIORITY = 9;

let world: World;
let em: EntityManager;
let log: string[];
let stepLog: () => string[];

beforeEach(() => {
    ({world, em, log, stepLog} = loggedWorld());
});

function onlyEntityWith(type: ComponentCtor<Component>): Entity {
    const found = [...new EntityQuery(world, [type])];
    expect(found.length).toBe(1);
    return found[0];
}

describe("running list: changes during a walk", () => {
    test("command buffer playback makes a later system runnable in the same pass", () => {
        world.getOrCreateSystem(EntityCommandBufferSystem);
        world.createSystem(probe(log, "spawner", {
            run: current => {
                if (current.time.tickCount === 1) current.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().createEntity("m", [new Marker()]);
            },
        }));
        world.createSystem(rootProbe(log, "after playback", {after: () => [EntityCommandBufferSystem], all: [[Marker]]}));
        expect(stepLog()).toEqual(["spawner", "after playback"]);
    });

    test("a system that idles and becomes runnable again during its own update runs once, and the next one still runs", () => {
        em.createEntity("p", [new Position()]);
        world.createSystem(probe(log, "self", {
            priority: FIRST,
            all: [[Position]],
            run: () => {
                em.destroyEntity(onlyEntityWith(Position));
                em.createEntity("p", [new Position()]);
            },
        }));
        world.createSystem(probe(log, "next", {priority: SECOND}));
        expect(stepLog()).toEqual(["self", "next"]);
        expect(stepLog()).toEqual(["self", "next"]);
    });

    test("an earlier idle system made runnable while the current one idles waits for the next pass", () => {
        em.createEntity("p", [new Position()]);
        world.createSystem(probe(log, "previous", {priority: FIRST}));
        world.createSystem(probe(log, "earlier", {priority: SECOND, all: [[Velocity]]}));
        world.createSystem(probe(log, "current", {
            priority: THIRD,
            all: [[Position]],
            run: () => {
                em.destroyEntity(onlyEntityWith(Position));
                em.createEntity("v", [new Velocity()]);
            },
        }));
        world.createSystem(probe(log, "later", {priority: FOURTH}));
        expect(stepLog()).toEqual(["previous", "current", "later"]);
        expect(stepLog()).toEqual(["previous", "earlier", "later"]);
    });

    test("an earlier idle system made runnable by the current one waits for the next pass", () => {
        world.createSystem(probe(log, "earlier", {priority: FIRST, all: [[Marker]]}));
        world.createSystem(probe(log, "current", {
            priority: SECOND,
            run: current => {
                if (current.time.tickCount === 1) em.createEntity("m", [new Marker()]);
            },
        }));
        expect(stepLog()).toEqual(["current"]);
        expect(stepLog()).toEqual(["earlier", "current"]);
    });

    test("a later system turned off and on again before the walk reaches it still runs; one turned off is skipped", () => {
        const v = em.createEntity("v", [new Velocity()]);
        const m = em.createEntity("m", [new Marker()]);
        world.createSystem(probe(log, "toggler", {
            priority: FIRST,
            run: () => {
                em.setEnabledState(v, DISABLED);
                em.setEnabledState(v, ENABLED);
                em.destroyEntity(m);
            },
        }));
        world.createSystem(probe(log, "flipped", {priority: SECOND, all: [[Velocity]]}));
        world.createSystem(probe(log, "idled", {priority: THIRD, all: [[Marker]]}));
        expect(stepLog()).toEqual(["toggler", "flipped"]);
    });

    test("a system disabling and re-enabling a later one, or disabling an earlier one, keeps the walk in order", () => {
        const earlier = world.createSystem(probe(log, "earlier", {priority: FIRST}));
        let later: System | undefined;
        world.createSystem(probe(log, "toggler", {
            priority: SECOND,
            run: () => {
                earlier.enabled = false;
                earlier.enabled = true;
                later!.enabled = false;
                later!.enabled = true;
            },
        }));
        later = world.createSystem(probe(log, "later", {priority: THIRD}));
        expect(stepLog()).toEqual(["earlier", "toggler", "later"]);
    });

    test("removing the system being updated does not skip the next one", () => {
        let selfCtor: SystemCtor<System> | undefined;
        selfCtor = probe(log, "removed", {priority: FIRST, run: current => current.removeSystem(selfCtor!)});
        world.createSystem(selfCtor);
        world.createSystem(probe(log, "next", {priority: SECOND}));
        expect(stepLog()).toEqual(["removed", "next"]);
        expect(stepLog()).toEqual(["next"]);
    });

    test("a system that removes itself and then makes a later idle system runnable lets that one run in the same pass", () => {
        let selfCtor: SystemCtor<System> | undefined;
        world.createSystem(probe(log, "previous", {priority: FIRST}));
        selfCtor = probe(log, "removed", {
            priority: SECOND,
            run: current => {
                current.removeSystem(selfCtor!);
                em.createEntity("m", [new Marker()]);
            },
        });
        world.createSystem(selfCtor);
        world.createSystem(probe(log, "woken", {priority: THIRD, all: [[Marker]]}));
        expect(stepLog()).toEqual(["previous", "removed", "woken"]);
    });

    function replacingWorld(create: (current: World, replacement: SystemCtor<System>) => void): void {
        let selfCtor: SystemCtor<System> | undefined;
        const replacement = probe(log, "replacement", {priority: SECOND});
        world.createSystem(probe(log, "previous", {priority: FIRST}));
        selfCtor = probe(log, "replaced", {
            priority: SECOND,
            run: current => {
                current.removeSystem(selfCtor!);
                create(current, replacement);
            },
        });
        world.createSystem(selfCtor);
        world.createSystem(probe(log, "next", {priority: THIRD}));
    }

    test("a system that removes itself and creates its replacement lets the replacement join from the next pass", () => {
        replacingWorld((current, replacement) => current.ensureSystemExists(replacement));
        expect(stepLog()).toEqual(["previous", "replaced", "next"]);
        expect(stepLog()).toEqual(["previous", "replacement", "next"]);
    });

    test("a replacement created with createSystemNow runs in the same pass, after the system it replaces", () => {
        replacingWorld((current, replacement) => current.createSystemNow(replacement));
        expect(stepLog()).toEqual(["previous", "replaced", "replacement", "next"]);
        expect(stepLog()).toEqual(["previous", "replacement", "next"]);
    });

    test("removing an earlier system during an update neither repeats nor skips the next one", () => {
        const earlierCtor = probe(log, "earlier", {priority: FIRST});
        world.createSystem(earlierCtor);
        world.createSystem(probe(log, "remover", {priority: SECOND, run: current => current.removeSystem(earlierCtor)}));
        world.createSystem(probe(log, "next", {priority: THIRD}));
        expect(stepLog()).toEqual(["earlier", "remover", "next"]);
        expect(stepLog()).toEqual(["remover", "next"]);
    });

    function creatingWorld(create: (current: World, created: SystemCtor<System>) => void): System[] {
        const createdCtors = [
            probe(log, "created before", {priority: BEFORE_MIDDLE_PRIORITY}),
            probe(log, "created tie", {priority: MIDDLE_PRIORITY}),
            probe(log, "created after", {priority: AFTER_MIDDLE_PRIORITY}),
        ];
        const created: System[] = [];
        world.createSystem(probe(log, "creator", {
            priority: MIDDLE_PRIORITY,
            run: current => {
                if (created.length > 0) return;
                for (const ctor of createdCtors) create(current, ctor);
                for (const ctor of createdCtors) created.push(current.tryGetSystem(ctor)!);
            },
        }));
        return created;
    }

    test("a system created during its group's update is set up at once but joins the update list on the next pass", () => {
        const created = creatingWorld((current, ctor) => current.ensureSystemExists(ctor));
        expect(stepLog()).toEqual(["creator"]);
        expect(created.length).toBe(3);
        expect(created.every(system => world.simulationSystemGroup!.systems.includes(system))).toBe(true);
        expect(stepLog()).toEqual(["created before", "creator", "created tie", "created after"]);
    });

    test("a system created with createSystemNow during an update runs in that pass when it sorts after the current one, otherwise from the next", () => {
        creatingWorld((current, ctor) => current.createSystemNow(ctor));
        expect(stepLog()).toEqual(["creator", "created tie", "created after"]);
        expect(stepLog()).toEqual(["created before", "creator", "created tie", "created after"]);
    });

    test("equal priorities run in creation order, also after being disabled and enabled in another order", () => {
        const systems = ["a", "b", "c", "d"].map(name => world.createSystem(probe(log, name, {priority: SAME_PRIORITY})));
        expect(stepLog()).toEqual(["a", "b", "c", "d"]);
        for (const system of systems) system.enabled = false;
        for (const system of [...systems].reverse()) system.enabled = true;
        expect(stepLog()).toEqual(["a", "b", "c", "d"]);
    });
});

const EQUIVALENCE_SEED = 0x5eed;
const EQUIVALENCE_SYSTEM_COUNT = 20;
const ALWAYS_RUNNING_SYSTEM_COUNT = 3;
const INITIAL_ENTITY_COUNT = 8;
const EQUIVALENCE_TICKS = 600;
const EQUIVALENCE_PRIORITIES = [0, 1, 2, 3];
const GROUP_PRIORITY = 1;
const SCENARIO_PRESENTATION_PRIORITY = 2;
const ROOT_SHARE = 0.6;
const GROUP_SHARE = 0.25;
const ANY_QUERY_CHANCE = 0.45;
const ALL_QUERY_CHANCE = 0.45;
const SECOND_QUERY_CHANCE = 0.3;
const SECOND_COMPONENT_CHANCE = 0.4;
const EXCLUDE_CHANCE = 0.25;
const ACT_CHANCE = 0.6;
const MIN_COMPONENTS_PER_ENTITY = 1;
const MAX_EXTRA_COMPONENTS_PER_ENTITY = 2;
const STEP_EVERY_TICKS = 3;
const STEP_PHASE = 0;
const SIMULATE_PHASE = 1;
const PASSES_PER_PHASE = 2;
const PASSES_PER_SYSTEM = EQUIVALENCE_TICKS * PASSES_PER_PHASE / STEP_EVERY_TICKS;
const NO_REQUIREMENTS: readonly QuerySpec[] = [];
const NO_SYSTEMS: readonly SystemCtor<System>[] = [];
const TOGGLEABLE = true;
const ALWAYS_ENABLED = false;

class Alpha extends Component {
}

class Beta extends Component {
}

class Gamma extends Component {
}

class Delta extends Component {
}

class Epsilon extends Component {
}

const SCENARIO_COMPONENTS: Types = [Alpha, Beta, Gamma, Delta, Epsilon];

interface QuerySpec {
    readonly include: Types;
    readonly exclude: Types;
}

type GroupedPlacement = "group" | "presentation";
type Placement = "root" | GroupedPlacement;

interface RootEdges {
    readonly after: readonly SystemCtor<System>[];
    readonly before: readonly SystemCtor<System>[];
}

interface ScenarioSystemSpec {
    readonly name: string;
    readonly priority: number;
    readonly placement: Placement;
    readonly toggleable: boolean;
    readonly any: readonly QuerySpec[];
    readonly all: readonly QuerySpec[];
}

interface ScenarioSpec {
    readonly systems: readonly ScenarioSystemSpec[];
    readonly groupAll: readonly QuerySpec[];
    readonly presentationAny: readonly QuerySpec[];
}

function pick<T>(random: RandomSource, items: readonly T[]): T {
    return items[Math.floor(random.next() * items.length)];
}

function chance(random: RandomSource, probability: number): boolean {
    return random.next() < probability;
}

function querySpec(random: RandomSource): QuerySpec {
    const first = pick(random, SCENARIO_COMPONENTS);
    const include = [first];
    if (chance(random, SECOND_COMPONENT_CHANCE)) include.push(pick(random, SCENARIO_COMPONENTS.filter(type => type !== first)));
    const excludable = SCENARIO_COMPONENTS.filter(type => !include.includes(type));
    const exclude = chance(random, EXCLUDE_CHANCE) ? [pick(random, excludable)] : [];
    return {include, exclude};
}

function querySpecs(random: RandomSource, probability: number): QuerySpec[] {
    if (!chance(random, probability)) return [];
    const specs = [querySpec(random)];
    if (chance(random, SECOND_QUERY_CHANCE)) specs.push(querySpec(random));
    return specs;
}

function placementOf(random: RandomSource): Placement {
    const roll = random.next();
    if (roll < ROOT_SHARE) return "root";
    return roll < ROOT_SHARE + GROUP_SHARE ? "group" : "presentation";
}

function scenarioSpec(seed: number): ScenarioSpec {
    const random = new Mulberry32Random(seed);
    const systems = Array.from({length: EQUIVALENCE_SYSTEM_COUNT}, (_, index): ScenarioSystemSpec => {
        const priority = pick(random, EQUIVALENCE_PRIORITIES);
        if (index < ALWAYS_RUNNING_SYSTEM_COUNT) return {name: `s${index}`, priority, placement: "root", toggleable: ALWAYS_ENABLED, any: NO_REQUIREMENTS, all: NO_REQUIREMENTS};
        return {
            name: `s${index}`,
            priority,
            placement: placementOf(random),
            toggleable: TOGGLEABLE,
            any: querySpecs(random, ANY_QUERY_CHANCE),
            all: querySpecs(random, ALL_QUERY_CHANCE),
        };
    });
    return {systems, groupAll: [querySpec(random)], presentationAny: [querySpec(random)]};
}

interface Toggleable {
    toggle(): void;
}

type ScenarioAction = (runtime: ScenarioRuntime, target: Entity | undefined, type: ComponentCtor<Component>) => void;

const SCENARIO_ACTIONS: readonly ScenarioAction[] = [
    runtime => runtime.live.push(runtime.entityManager.createEntity(undefined, runtime.components())),
    runtime => runtime.live.push(runtime.buffer.createEntity(undefined, runtime.components())),
    (runtime, target) => {
        if (target !== undefined) runtime.entityManager.destroyEntity(runtime.forget(target));
    },
    (runtime, target) => {
        if (target !== undefined) runtime.buffer.destroyEntity(runtime.forget(target));
    },
    (runtime, target) => {
        if (target !== undefined) runtime.entityManager.setEnabledState(target, !runtime.entityManager.isEnabled(target));
    },
    (runtime, target, type) => {
        if (target !== undefined && !runtime.entityManager.hasComponent(target, type)) runtime.entityManager.addComponent(target, new type());
    },
    (runtime, target, type) => {
        if (target !== undefined) runtime.entityManager.removeComponent(target, type);
    },
    runtime => pick(runtime.random, runtime.toggles).toggle(),
    runtime => runtime.world.archetypes.prune(),
];

class ScenarioRuntime {
    public readonly log: string[] = [];
    public readonly live: Entity[] = [];
    public readonly toggles: Toggleable[] = [];
    public readonly random: RandomSource;
    public tick = 0;

    public constructor(public readonly world: World, seed: number) {
        this.random = new Mulberry32Random(seed);
    }

    public get entityManager(): EntityManager {
        return this.world.entityManager;
    }

    public get buffer(): EntityCommandBuffer {
        return this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    }

    public record(name: string): void {
        this.log.push(`${this.tick} ${name}`);
    }

    public act(): void {
        const random = this.random;
        if (!chance(random, ACT_CHANCE)) return;
        const action = pick(random, SCENARIO_ACTIONS);
        const target = this.live.length === 0 ? undefined : pick(random, this.live);
        const type = pick(random, SCENARIO_COMPONENTS);
        action(this, target !== undefined && this.entityManager.exists(target) ? target : undefined, type);
    }

    public components(): Component[] {
        const count = MIN_COMPONENTS_PER_ENTITY + Math.floor(this.random.next() * (MAX_EXTRA_COMPONENTS_PER_ENTITY + 1));
        const types = new Set<ComponentCtor<Component>>();
        for (let i = 0; i < count; i++) types.add(pick(this.random, SCENARIO_COMPONENTS));
        return [...types].map(type => new type());
    }

    public forget(target: Entity): Entity {
        this.live.splice(this.live.indexOf(target), 1);
        return target;
    }
}

class ReferenceGate {
    public enabled = true;
    private readonly any: EntityQuery<Types, Types>[];
    private readonly all: EntityQuery<Types, Types>[];

    public constructor(world: World, any: readonly QuerySpec[], all: readonly QuerySpec[]) {
        this.any = any.map(spec => new EntityQuery(world, spec.include, spec.exclude));
        this.all = all.map(spec => new EntityQuery(world, spec.include, spec.exclude));
    }

    public open(): boolean {
        if (!this.enabled) return false;
        if (this.any.length > 0 && !this.any.some(query => query.hasEntity())) return false;
        return this.all.every(query => query.hasEntity());
    }
}

type RequirementMode = "tracked" | "checked when reached";

interface Requirer {
    requireAny(spec: QuerySpec): void;
    requireAll(spec: QuerySpec): void;
}

function scenarioWorld(spec: ScenarioSpec, mode: RequirementMode, seed: number): ScenarioRuntime {
    const runtime = new ScenarioRuntime(new World({platform: new MemoryPlatform()}), seed);
    const tracked = mode === "tracked";

    function gate(system: System & Requirer, any: readonly QuerySpec[], all: readonly QuerySpec[], toggleable: boolean): ReferenceGate | undefined {
        if (!tracked) {
            const reference = new ReferenceGate(system.world, any, all);
            if (toggleable) runtime.toggles.push({toggle: () => reference.enabled = !reference.enabled});
            return reference;
        }
        if (toggleable) runtime.toggles.push({toggle: () => system.enabled = !system.enabled});
        for (const query of any) system.requireAny(query);
        for (const query of all) system.requireAll(query);
        return undefined;
    }

    class ScenarioGroup extends SystemGroup implements Requirer {
        private reference: ReferenceGate | undefined;

        override systemGroup() {
            return RootSystemGroup;
        }

        override updateBefore(): readonly SystemCtor<System>[] {
            return [ScenarioPresentation, EntityCommandBufferSystem];
        }

        public requireAny(query: QuerySpec): void {
            this.requireAnyForUpdate(query.include, query.exclude);
        }

        public requireAll(query: QuerySpec): void {
            this.requireAllForUpdate(query.include, query.exclude);
        }

        protected override onCreate(): void {
            this.reference = gate(this, NO_REQUIREMENTS, spec.groupAll, TOGGLEABLE);
        }

        override onUpdate(): void {
            if (this.reference !== undefined && !this.reference.open()) return;
            runtime.record("group");
            super.onUpdate();
        }
    }

    class ScenarioPresentation extends PresentationSystemGroup implements Requirer {
        private reference: ReferenceGate | undefined;

        override updateBefore(): readonly SystemCtor<System>[] {
            return [EntityCommandBufferSystem];
        }

        public requireAny(query: QuerySpec): void {
            this.requireAnyForUpdate(query.include, query.exclude);
        }

        public requireAll(query: QuerySpec): void {
            this.requireAllForUpdate(query.include, query.exclude);
        }

        protected override onCreate(): void {
            this.reference = gate(this, spec.presentationAny, NO_REQUIREMENTS, TOGGLEABLE);
        }

        override onUpdate(): void {
            if (this.reference !== undefined && !this.reference.open()) return;
            runtime.record("presentation");
            super.onUpdate();
        }
    }

    const groupOf: Record<GroupedPlacement, GroupCtor> = {group: ScenarioGroup, presentation: ScenarioPresentation};
    const scenario = runtime.world;
    scenario.getOrCreateSystem(EntityCommandBufferSystem);
    scenario.getOrCreateSystem(ScenarioGroup);
    scenario.getOrCreateSystem(ScenarioPresentation);

    function rootEdges(systemSpec: ScenarioSystemSpec): RootEdges {
        if (systemSpec.priority < GROUP_PRIORITY) return {after: NO_SYSTEMS, before: [ScenarioGroup, ScenarioPresentation, EntityCommandBufferSystem]};
        if (systemSpec.priority < SCENARIO_PRESENTATION_PRIORITY) return {after: [ScenarioGroup], before: [ScenarioPresentation, EntityCommandBufferSystem]};
        return {after: [ScenarioGroup, ScenarioPresentation], before: [EntityCommandBufferSystem]};
    }

    function scenarioSystem(systemSpec: ScenarioSystemSpec): SystemCtor<System> {
        abstract class ScenarioSystem extends System implements Requirer {
            private reference: ReferenceGate | undefined;

            public requireAny(query: QuerySpec): void {
                this.requireAnyForUpdate(query.include, query.exclude);
            }

            public requireAll(query: QuerySpec): void {
                this.requireAllForUpdate(query.include, query.exclude);
            }

            protected override onCreate(): void {
                this.reference = gate(this, systemSpec.any, systemSpec.all, systemSpec.toggleable);
            }

            onUpdate(): void {
                if (this.reference !== undefined && !this.reference.open()) return;
                runtime.record(systemSpec.name);
                runtime.act();
            }
        }

        const placement = systemSpec.placement;
        if (placement === "root") {
            const edges = rootEdges(systemSpec);
            return class extends ScenarioSystem {
                override systemGroup(): GroupCtor {
                    return RootSystemGroup;
                }

                override updateAfter(): readonly SystemCtor<System>[] {
                    return edges.after;
                }

                override updateBefore(): readonly SystemCtor<System>[] {
                    return edges.before;
                }
            };
        }
        return class extends ScenarioSystem {
            override priority(): number {
                return systemSpec.priority;
            }

            override systemGroup(): GroupCtor {
                return groupOf[placement];
            }
        };
    }

    for (const systemSpec of spec.systems) scenario.createSystem(scenarioSystem(systemSpec));
    return runtime;
}

function runScenario(runtime: ScenarioRuntime): void {
    const scenario = runtime.world;
    for (let i = 0; i < INITIAL_ENTITY_COUNT; i++) runtime.live.push(scenario.entityManager.createEntity(undefined, runtime.components()));
    for (let tick = 0; tick < EQUIVALENCE_TICKS; tick++) {
        runtime.tick = tick;
        const phase = tick % STEP_EVERY_TICKS;
        if (phase === STEP_PHASE) scenario.step(FRAME_MS);
        else if (phase === SIMULATE_PHASE) scenario.stepSimulation(FRAME_MS);
        else scenario.renderFrame(FRAME_MS);
    }
}

function passesPerName(log: readonly string[]): Map<string, number> {
    const passes = new Map<string, number>();
    for (const entry of log) {
        const name = entry.split(" ")[1];
        passes.set(name, (passes.get(name) ?? 0) + 1);
    }
    return passes;
}

describe("running list: order equivalence", () => {
    test("tracked requirements produce the same update order as checking every system when the walk reaches it", () => {
        const spec = scenarioSpec(EQUIVALENCE_SEED);
        const tracked = scenarioWorld(spec, "tracked", EQUIVALENCE_SEED);
        const reference = scenarioWorld(spec, "checked when reached", EQUIVALENCE_SEED);
        runScenario(tracked);
        runScenario(reference);

        const passes = passesPerName(reference.log);
        const sometimesIdle = [...passes.values()].filter(count => count < PASSES_PER_SYSTEM).length;
        expect(passes.size).toBeGreaterThan(EQUIVALENCE_SYSTEM_COUNT / 2);
        expect(sometimesIdle).toBeGreaterThan(EQUIVALENCE_SYSTEM_COUNT / 4);
        expect(tracked.log.length).toBe(reference.log.length);
        expect(tracked.log).toEqual(reference.log);
        expect(tracked.world.enabledEntityCount).toBe(reference.world.enabledEntityCount);
    });
});

import {describe, expect, test} from "../../engine/testing/harness";
import {BlueprintTrace} from "../../engine/blueprints";
import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Vec3} from "../../engine/math";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {blueprintFixtureCatalog, blueprintFixtureText} from "./blueprintFixtures";
import {compileBlueprint} from "./compileBlueprint";
import {Alarm, AlarmSystem} from "./fixtures/generated/customEvents";
import {addPoints, Scorer, ScorerSystem} from "./fixtures/generated/functions";

const MANY_RAISES = 1000;
const LOUDNESS = 3;
const NO_RINGS = 0;
const ONE_RING = 1;
const POINTS = 3;
const FIRST_TICK = 1;
const SECOND_TICK = 2;
const DISABLED = false;
const ENABLED = true;
const SCORER_GRAPH = "Scorer";
const ALARM_FIXTURE = "customEvents";
const ALARM_PATH = "blueprints/alarm.blueprint.json";
const NO_BREAKPOINTS: readonly string[] = [];
const AT = Vec3.alloc(1, 2, 3);

function emptyWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function ringsOf(world: World, entity: Entity): number | undefined {
    return world.entityManager.getComponent<Alarm>(entity, Alarm)?.rings;
}

function withTracing(action: () => void): void {
    const tracedBefore = globalThis.JSENGINE_BLUEPRINT_TRACE;
    globalThis.JSENGINE_BLUEPRINT_TRACE = true;
    try {
        action();
    } finally {
        globalThis.JSENGINE_BLUEPRINT_TRACE = tracedBefore;
    }
}

describe("custom event queues at runtime", () => {
    test("raising on an entity without the component, or a destroyed one, queues nothing, so none of those calls runs once the entity is an owner", () => {
        const world = emptyWorld();
        const system = world.getOrCreateSystem(AlarmSystem);
        const plain = world.entityManager.createEntity("plain");
        const gone = world.entityManager.createEntity("gone", [new Alarm()]);
        world.entityManager.destroyEntity(gone);
        for (let raise = 0; raise < MANY_RAISES; raise++) {
            Alarm.raiseRang(world, plain, LOUDNESS, plain, AT);
            Alarm.raiseRang(world, gone, LOUDNESS, gone, AT);
            Alarm.raiseQuiet(world, plain);
        }
        system.update();
        world.entityManager.addComponent(plain, new Alarm());
        system.update();
        expect(ringsOf(world, plain)).toBe(NO_RINGS);
    });

    test("a call raised on a disabled owner is dropped, and one raised on an owner that loses the component before the next update never runs", () => {
        const world = emptyWorld();
        const system = world.getOrCreateSystem(AlarmSystem);
        const owner = world.entityManager.createEntity("owner", [new Alarm()]);
        const other = world.entityManager.createEntity("other", [new Alarm()]);
        world.entityManager.setEnabledState(owner, DISABLED);
        Alarm.raiseRang(world, owner, LOUDNESS, owner, AT);
        world.entityManager.setEnabledState(owner, ENABLED);
        system.update();
        expect(ringsOf(world, owner)).toBe(NO_RINGS);

        Alarm.raiseRang(world, owner, LOUDNESS, owner, AT);
        world.entityManager.removeComponent(owner, Alarm);
        system.update();
        world.entityManager.addComponent(owner, new Alarm());
        system.update();
        expect([ringsOf(world, owner), ringsOf(world, other)]).toEqual([NO_RINGS, ONE_RING]);
    });

    test("a graph that runs for disabled owners queues calls raised on them", () => {
        const file = JSON.parse(blueprintFixtureText(ALARM_FIXTURE));
        const compiled = compileBlueprint(parseBlueprintFile({...file, component: {...file.component, includeDisabled: true}}, ALARM_PATH), blueprintFixtureCatalog(), ALARM_PATH);
        expect(compiled.problems).toEqual([]);
        expect(compiled.source.includes("if (!world.entityManager.exists(entity) || !world.entityManager.hasComponent(entity, Alarm) || !world.tryGetSystem(AlarmSystem)?.enabled) return;")).toBe(true);
        expect(compiled.source.includes("isEnabled")).toBe(false);
    });
});

describe("graph functions called from hand-written code while tracing", () => {
    test("before the graph's system has ever updated the call runs and records nothing, and later calls outside its rows record nothing either", () => {
        withTracing(() => {
            const world = emptyWorld();
            const traces = world.resources.insert(new BlueprintTrace());
            traces.watch(SCORER_GRAPH, null, NO_BREAKPOINTS);
            traces.beginTick(FIRST_TICK, "armed");
            const system = world.getOrCreateSystem(ScorerSystem);
            const scorer = world.entityManager.createEntity("scorer", [new Scorer()]);
            const graph = traces.graphNamed(SCORER_GRAPH);
            expect(addPoints(world, scorer, POINTS)).toBe(POINTS);
            expect([graph.snapshot().nodes, graph.current, graph.hitBreakpoint]).toEqual([[], undefined, undefined]);

            system.update();
            expect(graph.snapshot().nodes.length > 0).toBe(true);
            traces.beginTick(SECOND_TICK, "armed");
            addPoints(world, scorer, POINTS);
            expect(graph.snapshot().nodes).toEqual([]);
        });
    });
});

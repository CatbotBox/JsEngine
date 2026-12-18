import {describe, expect, test} from "../../engine/testing/harness";
import {BlueprintTrace} from "../../engine/blueprints";
import {EntityCommandBufferSystem, NULL_ENTITY, World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Velocity} from "../../engine/motion";
import {Sleeping, Trigger} from "../../engine/physics";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Seeker, SeekerSystem, sweepTriggers, triggerIndexOver} from "./fixtures/generated/queries";

const DISABLED = false;
const NO_PUSH = 0;
const ONE_PUSH = 1;
const TWO_PUSHES = 2;
const NO_VISITS = 0;
const ONE_VISIT = 1;
const TWO_VISITS = 2;
const FIRST_INDEX = 0;
const SECOND_INDEX = 1;
const THIRD_INDEX = 2;
const NO_MATCHES = 0;
const TWO_MATCHES = 2;
const THREE_MATCHES = 3;
const NO_INDEX = -1;
const BELOW_ALL = -1;
const ABOVE_ALL = 5;
const REPEATED_CALLS = 100;
const ONE_QUERY = 1;
const FIRST_TICK = 1;
const SEEKER_GRAPH = "Seeker";
const NO_BREAKPOINTS: readonly string[] = [];

interface SeekerState {
    readonly visits: number;
    readonly lastIndex: number;
    readonly counted: number;
    readonly first: Entity;
    readonly found: boolean;
}

function emptyWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function seekerOf(world: World, entity: Entity): Seeker {
    return world.entityManager.getComponent<Seeker>(entity, Seeker)!;
}

function stateOf(world: World, entity: Entity): SeekerState {
    const {visits, lastIndex, counted, first, found} = seekerOf(world, entity);
    return {visits, lastIndex, counted, first, found};
}

function pushesOf(world: World, entities: readonly Entity[]): (number | undefined)[] {
    return entities.map(entity => world.entityManager.getComponent<Velocity>(entity, Velocity)?.xUnitsPerSecond);
}

function existing(world: World, entities: readonly Entity[]): boolean[] {
    return entities.map(entity => world.entityManager.exists(entity));
}

function playBack(world: World): void {
    world.getOrCreateSystem(EntityCommandBufferSystem).update();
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

describe("query nodes at runtime", () => {
    test("For Each runs its body once per enabled match in entity order, leaving out excluded and disabled entities, and Count and First agree with it", () => {
        const world = emptyWorld(), entities = world.entityManager;
        const system = world.getOrCreateSystem(SeekerSystem);
        const owner = entities.createEntity("owner", [new Seeker()]);
        const first = entities.createEntity("first", [new Velocity()]);
        const second = entities.createEntity("second", [new Velocity()]);
        const asleep = entities.createEntity("asleep", [new Velocity(), new Sleeping()]);
        const hidden = entities.createEntity("hidden", [new Velocity()]);
        entities.setEnabledState(hidden, DISABLED);
        system.update();
        expect(pushesOf(world, [first, second, asleep, hidden])).toEqual([ONE_PUSH, ONE_PUSH, NO_PUSH, NO_PUSH]);
        expect(stateOf(world, owner)).toEqual({visits: TWO_VISITS, lastIndex: SECOND_INDEX, counted: TWO_MATCHES, first, found: true});
    });

    test("with nothing to match the body never runs, completed still does, Count gives none and First gives no entity", () => {
        const world = emptyWorld();
        const system = world.getOrCreateSystem(SeekerSystem);
        const owner = world.entityManager.createEntity("owner", [new Seeker()]);
        system.update();
        expect(stateOf(world, owner)).toEqual({visits: NO_VISITS, lastIndex: FIRST_INDEX, counted: NO_MATCHES, first: NULL_ENTITY, found: false});
        expect(seekerOf(world, owner).swept).toBe(NO_MATCHES);
    });

    test("every owner's row runs its own loop, and a loop over the owners themselves while their rows stream reaches every owner from every row", () => {
        const world = emptyWorld(), entities = world.entityManager;
        const system = world.getOrCreateSystem(SeekerSystem);
        const owners = [entities.createEntity("left", [new Seeker()]), entities.createEntity("right", [new Seeker()])];
        const moving = entities.createEntity("moving", [new Velocity()]);
        system.update();
        expect(pushesOf(world, [moving])).toEqual([TWO_PUSHES]);
        expect(owners.map(owner => seekerOf(world, owner).visits)).toEqual([ONE_VISIT, ONE_VISIT]);
        expect(owners.map(owner => seekerOf(world, owner).greeted)).toEqual([TWO_VISITS, TWO_VISITS]);
    });

    test("destroying each match inside the body visits all of them, disabled ones included, and they are gone once the command buffer plays back", () => {
        const world = emptyWorld(), entities = world.entityManager;
        const system = world.getOrCreateSystem(SeekerSystem);
        const owner = entities.createEntity("owner", [new Seeker()]);
        const doomed = [entities.createEntity("plain", [new Trigger()]), entities.createEntity("hidden", [new Trigger()]), entities.createEntity("moving", [new Trigger(), new Velocity()])];
        entities.setEnabledState(doomed[SECOND_INDEX], DISABLED);
        system.update();
        expect([seekerOf(world, owner).swept, ...existing(world, doomed)]).toEqual([THREE_MATCHES, true, true, true]);
        playBack(world);
        expect(existing(world, doomed)).toEqual([false, false, false]);
        system.update();
        expect(seekerOf(world, owner).swept).toBe(NO_MATCHES);
    });

    test("graph functions called from hand-written code keep one query per world, and a Return inside the loop leaves the function early", () => {
        const world = emptyWorld(), entities = world.entityManager;
        entities.createEntity("plain", [new Trigger()]);
        entities.setEnabledState(entities.createEntity("hidden", [new Trigger()]), DISABLED);
        entities.createEntity("moving", [new Trigger(), new Velocity()]);
        const listenersBefore = world.archetypes.onCreateArchetype.listenerCount;
        expect([triggerIndexOver(world, NULL_ENTITY, BELOW_ALL), triggerIndexOver(world, NULL_ENTITY, FIRST_INDEX), triggerIndexOver(world, NULL_ENTITY, SECOND_INDEX)]).toEqual([FIRST_INDEX, SECOND_INDEX, THIRD_INDEX]);
        for (let call = 0; call < REPEATED_CALLS; call++) expect(triggerIndexOver(world, NULL_ENTITY, ABOVE_ALL)).toBe(NO_INDEX);
        expect(sweepTriggers(world, NULL_ENTITY)).toBe(THREE_MATCHES);
        expect(world.archetypes.onCreateArchetype.listenerCount).toBe(listenersBefore + ONE_QUERY);
        expect(triggerIndexOver(emptyWorld(), NULL_ENTITY, BELOW_ALL)).toBe(NO_INDEX);
    });

    test("while traced, For Each is recorded on reaching it and once per pass of its body, and records the entity and index its body read", () => {
        withTracing(() => {
            const world = emptyWorld(), entities = world.entityManager;
            const traces = world.resources.insert(new BlueprintTrace());
            traces.watch(SEEKER_GRAPH, null, NO_BREAKPOINTS);
            traces.beginTick(FIRST_TICK, "armed");
            const system = world.getOrCreateSystem(SeekerSystem);
            entities.createEntity("owner", [new Seeker()]);
            entities.createEntity("first", [new Velocity()]);
            const second = entities.createEntity("second", [new Velocity()]);
            system.update();
            const nodes = new Map(traces.graphNamed(SEEKER_GRAPH).snapshot().nodes.map(node => [node.id, node]));
            expect([nodes.get("each")?.runs, nodes.get("push")?.runs]).toEqual([ONE_VISIT + TWO_VISITS, TWO_VISITS]);
            expect(nodes.get("each")?.values).toEqual({entity: second, index: SECOND_INDEX});
        });
    });
});

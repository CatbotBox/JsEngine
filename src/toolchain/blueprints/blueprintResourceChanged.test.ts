import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {recreateSystems} from "../../engine/core/recreateSystems";
import {Vec} from "../../engine/math";
import {PhysicsSettings} from "../../engine/physics";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Watcher, WatcherSystem} from "./fixtures/generated/resourceChanged";

const TICK_MS = 20;
const HERTZ = 60;
const OTHER_HERTZ = 70;
const DISABLED = false;
const ENABLED = true;

interface WatchedWorld {
    readonly world: World;
    readonly settings: PhysicsSettings;
}

function watchedWorld(): WatchedWorld {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(WatcherSystem);
    return {world, settings: world.resources.insert(Object.assign(new PhysicsSettings(), {contactHertz: HERTZ}))};
}

function watcherIn(world: World): Entity {
    return world.entityManager.createEntity("watcher", [new Watcher()]);
}

function changesSeenBy(world: World, entity: Entity): readonly [hertz: number, hertzAgain: number, gravity: number] {
    const {hertzChanges, hertzChangesToo, gravityChanges} = world.entityManager.getComponent<Watcher>(entity, Watcher)!;
    return [hertzChanges, hertzChangesToo, gravityChanges];
}

function hertzSeenBy(world: World, entity: Entity): number {
    return world.entityManager.getComponent<Watcher>(entity, Watcher)!.hertz;
}

describe("Resource Changed at runtime", () => {
    test("it runs in the graph's first tick for every owner, and then only in a tick that finds another value, in every node that names the field", () => {
        const {world, settings} = watchedWorld(), owners = [watcherIn(world), watcherIn(world)];
        world.step(TICK_MS);
        world.step(TICK_MS);
        expect(owners.map(owner => changesSeenBy(world, owner))).toEqual([[1, 1, 1], [1, 1, 1]]);
        settings.contactHertz = OTHER_HERTZ;
        world.step(TICK_MS);
        world.step(TICK_MS);
        expect(owners.map(owner => changesSeenBy(world, owner))).toEqual([[2, 2, 1], [2, 2, 1]]);
        expect(owners.map(owner => hertzSeenBy(world, owner))).toEqual([OTHER_HERTZ, OTHER_HERTZ]);
    });

    test("two changes within a tick run it once, and a change that is taken back runs nothing", () => {
        const {world, settings} = watchedWorld(), owner = watcherIn(world);
        world.step(TICK_MS);
        settings.contactHertz = HERTZ + 1;
        settings.contactHertz = OTHER_HERTZ;
        world.step(TICK_MS);
        expect(changesSeenBy(world, owner)).toEqual([2, 2, 1]);
        settings.contactHertz = HERTZ;
        settings.contactHertz = OTHER_HERTZ;
        world.step(TICK_MS);
        expect(changesSeenBy(world, owner)).toEqual([2, 2, 1]);
    });

    test("a vector changed in place counts as changed, one written with the same values does not", () => {
        const {world, settings} = watchedWorld(), owner = watcherIn(world), gravity = settings.gravityUnitsPerSecondSquared;
        world.step(TICK_MS);
        Vec.set3(gravity, 0, -1, 0);
        world.step(TICK_MS);
        expect(changesSeenBy(world, owner)).toEqual([1, 1, 2]);
        Vec.set3(gravity, 0, -1, 0);
        world.step(TICK_MS);
        expect(changesSeenBy(world, owner)).toEqual([1, 1, 2]);
    });

    test("a value that is not a number is the same in the next tick", () => {
        const {world, settings} = watchedWorld(), owner = watcherIn(world);
        settings.contactHertz = NaN;
        world.step(TICK_MS);
        world.step(TICK_MS);
        expect(changesSeenBy(world, owner)).toEqual([1, 1, 1]);
    });

    test("an owner that comes later or was disabled misses what the graph already saw, and a graph without enabled owners sees the change when it runs again", () => {
        const {world, settings} = watchedWorld(), owner = watcherIn(world), hidden = watcherIn(world);
        world.entityManager.setEnabledState(hidden, DISABLED);
        world.step(TICK_MS);
        const later = watcherIn(world);
        world.entityManager.setEnabledState(hidden, ENABLED);
        world.step(TICK_MS);
        expect([owner, hidden, later].map(entity => changesSeenBy(world, entity))).toEqual([[1, 1, 1], [0, 0, 0], [0, 0, 0]]);
        for (const entity of [owner, hidden, later]) world.entityManager.setEnabledState(entity, DISABLED);
        settings.contactHertz = OTHER_HERTZ;
        world.step(TICK_MS);
        world.entityManager.setEnabledState(later, ENABLED);
        world.step(TICK_MS);
        expect(changesSeenBy(world, later)).toEqual([1, 1, 0]);
    });

    test("a system made anew, as Stop does, runs it again in its first tick", () => {
        const {world} = watchedWorld(), owner = watcherIn(world);
        world.step(TICK_MS);
        recreateSystems(world, [WatcherSystem]);
        world.step(TICK_MS);
        expect(changesSeenBy(world, owner)).toEqual([2, 2, 2]);
    });
});

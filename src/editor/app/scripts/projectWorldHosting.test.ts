import {describe, expect, FakeHostedWorker, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {HostedWorld} from "@jsengine/engine/hostedWorlds";
import type {HostedChild, HostedWorker} from "@jsengine/engine/hostedWorlds";
import {RunOptions, TASK_SYSTEMS} from "@jsengine/engine/tasks";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {EditorAppProject} from "./editorAppProject";
import {PROJECT_WORLD_RUN_MODE} from "../../model/projectWorldSession";
import {EditorAppProjectHostingSystem, PROJECT_WORLD_ENTITY_NAME} from "./projectWorldHosting";

function workerOf(child: HostedChild): HostedWorker | undefined {
    return child.placement === "ownWorker" ? child.worker : undefined;
}

function hostingWorld(): {readonly world: World, readonly session: FakeProjectWorldSession} {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, [...TASK_SYSTEMS, EditorAppProjectHostingSystem]);
    const session = new FakeProjectWorldSession("cells");
    world.resources.getOrCreate(EditorAppProject).session = session;
    return {world, session};
}

function hostingEntities(world: World): Entity[] {
    return [...world.entities()].filter(entity => world.entityManager.hasComponent(entity, HostedWorld));
}

describe("EditorAppProjectHostingSystem", () => {
    test("hosts the session's project world on one entity, swaps the child on a reload and deletes the entity when the world stops", () => {
        const {world, session} = hostingWorld();
        world.step();
        expect(hostingEntities(world)).toEqual([]);
        const first = new FakeHostedWorker();
        session.hostedWorker = first;
        world.step();
        const [entity] = hostingEntities(world);
        const em = world.entityManager;
        expect(em.nameOf(entity)).toBe(PROJECT_WORLD_ENTITY_NAME);
        expect(workerOf(em.getComponent<HostedWorld>(entity, HostedWorld)!.child)).toBe(first);
        expect(em.getComponent<RunOptions>(entity, RunOptions)!.mode).toEqual(PROJECT_WORLD_RUN_MODE);
        const reloaded = new FakeHostedWorker();
        session.hostedWorker = reloaded;
        world.step();
        expect(hostingEntities(world)).toEqual([entity]);
        expect(workerOf(em.getComponent<HostedWorld>(entity, HostedWorld)!.child)).toBe(reloaded);
        expect(first.stops).toBe(1);
        session.hostedWorker = undefined;
        world.step();
        expect([em.exists(entity), reloaded.stops]).toEqual([false, 1]);
    });
});

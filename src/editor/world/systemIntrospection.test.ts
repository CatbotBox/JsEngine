import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Component, System, SystemGroup, World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {getOwner} from "../../engine/core/ownership";
import {LocalPosition} from "../../engine/translation/localPosition";
import {describeSystems, isRunningInHierarchy, QueryAccessRecorder, queryMatches, streamReaches} from "./systemIntrospection";
import type {SystemDescription} from "./systemIntrospection";

class Health extends Component {
    public hp = 1;
}

class Frozen extends Component {
}

class MovementGroup extends SystemGroup {
}

class MoveSystem extends System {
    private readonly movers = this.createEntityQuery([LocalPosition], [Frozen]);

    protected override systemGroup() {
        return MovementGroup;
    }

    public onUpdate(): void {
        this.movers.stream({read: {position: LocalPosition}, write: {health: Health}, optional: {frozen: Frozen}}).forEach(() => undefined);
    }
}

const position = ComponentType.of(LocalPosition);
const health = ComponentType.of(Health);
const frozen = ComponentType.of(Frozen);

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function moveSystemIn(descriptions: readonly SystemDescription[]): SystemDescription {
    const found = descriptions.find(description => description.system instanceof MoveSystem);
    if (found === undefined) throw new Error("MoveSystem was not described");
    return found;
}

function archetypeOf(world: World, entity: Entity) {
    return getOwner(world, entity)!;
}

describe("system introspection", () => {
    test("describes each system with its group path and query types", () => {
        const world = newWorld();
        world.getOrCreateSystem(MoveSystem);
        const recorder = new QueryAccessRecorder(world);

        const move = moveSystemIn(describeSystems(world, recorder));

        expect(move.groupPath.map(group => group.constructor.name)).toEqual(["SimulationSystemGroup", "MovementGroup"]);
        expect(move.queries.length).toBe(1);
        expect(move.queries[0].required).toEqual([position]);
        expect(move.queries[0].excluded).toEqual([frozen]);
        expect(move.queries[0].streams).toEqual([]);
        expect(describeSystems(world, recorder).some(description => description.system instanceof MovementGroup)).toBe(true);
    });

    test("records read, write and optional once a stream runs, once per shape", () => {
        const world = newWorld();
        const system = world.getOrCreateSystem(MoveSystem);
        const recorder = new QueryAccessRecorder(world);
        recorder.attach();
        try {
            system.update();
            system.update();
        } finally {
            recorder.detach();
        }

        const streams = moveSystemIn(describeSystems(world, recorder)).queries[0].streams;

        expect(streams).toEqual([{read: [position], write: [health], optional: [frozen]}]);
    });

    test("ignores streams of another world", () => {
        const watched = newWorld();
        const other = newWorld();
        const system = other.getOrCreateSystem(MoveSystem);
        const recorder = new QueryAccessRecorder(watched);
        recorder.attach();
        try {
            system.update();
        } finally {
            recorder.detach();
        }

        expect(recorder.streamsOf(system.ownedQueries[0])).toEqual([]);
    });

    test("detaching leaves another recorder observing", () => {
        const world = newWorld();
        const system = world.getOrCreateSystem(MoveSystem);
        const replaced = new QueryAccessRecorder(world);
        const current = new QueryAccessRecorder(world);
        replaced.attach();
        current.attach();
        replaced.detach();
        try {
            system.update();
        } finally {
            current.detach();
        }

        expect(current.streamsOf(system.ownedQueries[0]).length).toBe(1);
    });

    test("matches a query against an archetype and a stream against its read and write types", () => {
        const world = newWorld();
        const system = world.getOrCreateSystem(MoveSystem);
        const recorder = new QueryAccessRecorder(world);
        recorder.attach();
        try {
            system.update();
        } finally {
            recorder.detach();
        }
        const em = world.entityManager;
        const mover = em.createEntity("mover", [new LocalPosition(), new Health()]);
        const unhurt = em.createEntity("unhurt", [new LocalPosition()]);
        const iced = em.createEntity("iced", [new LocalPosition(), new Health(), new Frozen()]);
        const query = moveSystemIn(describeSystems(world, recorder)).queries[0];

        expect(queryMatches(query, archetypeOf(world, mover))).toBe(true);
        expect(queryMatches(query, archetypeOf(world, unhurt))).toBe(true);
        expect(queryMatches(query, archetypeOf(world, iced))).toBe(false);
        expect(streamReaches(query.streams[0], archetypeOf(world, mover))).toBe(true);
        expect(streamReaches(query.streams[0], archetypeOf(world, unhurt))).toBe(false);
    });

    test("a system runs in the hierarchy only while it and its groups are enabled", () => {
        const world = newWorld();
        world.getOrCreateSystem(MoveSystem);
        const recorder = new QueryAccessRecorder(world);

        expect(isRunningInHierarchy(moveSystemIn(describeSystems(world, recorder)))).toBe(true);
        world.tryGetSystem(MovementGroup)!.enabled = false;
        expect(isRunningInHierarchy(moveSystemIn(describeSystems(world, recorder)))).toBe(false);
    });
});

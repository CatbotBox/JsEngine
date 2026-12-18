import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Position, Tag, Velocity} from "./coreTestFixtures";
import {World} from "./world";
import {WorldQueries} from "./worldQueries";

const ONE_MATCH = 1;
const TWO_MATCHES = 2;

function emptyWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

describe("WorldQueries", () => {
    test("gives each world one query of its own, made on first use and kept for later calls", () => {
        const queries = new WorldQueries([Position], [Tag]);
        const first = emptyWorld(), second = emptyWorld();
        first.entityManager.createEntity("plain", [new Position()]);
        first.entityManager.createEntity("moving", [new Position(), new Velocity()]);
        first.entityManager.createEntity("tagged", [new Position(), new Tag()]);
        second.entityManager.createEntity("plain", [new Position()]);
        const firstQuery = queries.of(first);
        expect(queries.of(first)).toBe(firstQuery);
        expect(queries.of(second)).not.toBe(firstQuery);
        expect([firstQuery.enabledEntityCount(), queries.of(second).enabledEntityCount()]).toEqual([TWO_MATCHES, ONE_MATCH]);
    });

    test("a query made before the world holds matching entities sees the ones created later", () => {
        const queries = new WorldQueries([Velocity]);
        const world = emptyWorld();
        const query = queries.of(world);
        world.entityManager.createEntity("moving", [new Velocity()]);
        expect(query.enabledEntityCount()).toBe(ONE_MATCH);
    });
});

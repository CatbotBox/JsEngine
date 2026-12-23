import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import type {Entity} from "./entity";
import type {EntityManager} from "./entityManager";
import {BLOCK_SIZE} from "./componentStore";
import {ComponentLookup} from "./componentLookup";
import {tryGetComponentForWrite} from "./componentForWrite";
import {Position, rowsChangedSince, Velocity} from "./coreTestFixtures";
import {types} from "util";

const BLOCKS_SPAWNED = 2;
const WRITTEN_X = 99;
const READ_ONLY = true;

let world: World;
let em: EntityManager;
let positions: ComponentLookup<Position>;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
    positions = new ComponentLookup(world, Position);
});

const spawn = (count: number): Entity[] => Array.from({length: count}, (_, index) => {
    const entity = em.createEntity();
    em.addComponent(entity, new Position(index, 0));
    return entity;
});

describe("tryGetComponentForWrite", () => {
    test("stamps the written row's block so a filtered reader wakes for it", () => {
        const entities = spawn(BLOCK_SIZE * BLOCKS_SPAWNED);
        const mark = world.changeStamps.advance();
        expect(rowsChangedSince(world, mark, [Position])).toEqual([]);

        const target = entities[BLOCK_SIZE];
        tryGetComponentForWrite(positions, target)!.x = WRITTEN_X;

        const changed = rowsChangedSince(world, mark, [Position]);
        expect(changed.includes(target)).toBe(true);
        expect(changed.includes(entities[0])).toBe(false);
        expect(em.getComponent<Position>(target, Position)!.x).toBe(WRITTEN_X);
    });

    test("returns the stored component itself, not a tracking proxy", () => {
        const [entity] = spawn(1);
        const component = tryGetComponentForWrite(positions, entity)!;
        expect(types.isProxy(component)).toBe(false);
        expect(component).toBe(positions.tryGetComponent(entity, READ_ONLY)!);
    });

    test("returns undefined for an entity without the component or one that was destroyed", () => {
        const [destroyed] = spawn(1);
        em.destroyEntity(destroyed);
        const bare = em.createEntity();
        em.addComponent(bare, new Velocity());
        expect(tryGetComponentForWrite(positions, destroyed)).toBeUndefined();
        expect(tryGetComponentForWrite(positions, bare)).toBeUndefined();
    });
});

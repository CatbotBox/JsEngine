import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component} from "../core/component";
import {World} from "../core/world";
import {LocalPosition} from "../translation/localPosition";
import {QueryFilter} from "./queryFilter";

class Enemy extends Component {
}

class Spent extends Component {
}

class Boss extends Component {
}

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

describe("QueryFilter", () => {
    test("an empty filter passes every entity, a destroyed one too", () => {
        const world = newWorld(), filter = new QueryFilter(), entity = world.entityManager.createEntity("rock", [new LocalPosition()]);
        expect(filter.isEmpty).toBe(true);
        expect(filter.passes(world, entity)).toBe(true);
        world.entityManager.destroyEntity(entity);
        expect(filter.passes(world, entity)).toBe(true);
    });

    test("an entity passes when it has every required component and none of the excluded ones", () => {
        const world = newWorld(), em = world.entityManager, filter = new QueryFilter([Enemy], [Spent]);
        const enemy = em.createEntity("enemy", [new Enemy()]), spent = em.createEntity("spent", [new Enemy(), new Spent()]);
        const rock = em.createEntity("rock", [new LocalPosition()]), boss = em.createEntity("boss", [new Enemy(), new Boss()]);
        expect(filter.isEmpty).toBe(false);
        expect([enemy, spent, rock, boss, enemy].map(entity => filter.passes(world, entity))).toEqual([true, false, false, true, true]);
        expect(new QueryFilter([Enemy, Boss]).passes(world, enemy)).toBe(false);
        expect(new QueryFilter(undefined, [Boss]).passes(world, boss)).toBe(false);
        expect(new QueryFilter(undefined, [Boss]).passes(world, rock)).toBe(true);
    });

    test("an entity that changes archetype is judged again", () => {
        const world = newWorld(), em = world.entityManager, filter = new QueryFilter([Enemy], [Spent]);
        const enemy = em.createEntity("enemy", [new Enemy()]);
        expect(filter.passes(world, enemy)).toBe(true);
        em.addComponent(enemy, new Spent());
        expect(filter.passes(world, enemy)).toBe(false);
        em.removeComponent(enemy, Spent);
        expect(filter.passes(world, enemy)).toBe(true);
    });

    test("a destroyed entity fails any non-empty filter, an excluding one too", () => {
        const world = newWorld(), em = world.entityManager, enemy = em.createEntity("enemy", [new Enemy()]);
        const requiring = new QueryFilter([Enemy]), excluding = new QueryFilter(undefined, [Spent]);
        expect([requiring.passes(world, enemy), excluding.passes(world, enemy)]).toEqual([true, true]);
        em.destroyEntity(enemy);
        expect([requiring.passes(world, enemy), excluding.passes(world, enemy)]).toEqual([false, false]);
    });
});

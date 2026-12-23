import {describe, expect, test} from "../testing/harness";
import {childrenOf, hierarchyWorld, node} from "../testing/hierarchyRig";
import type {World} from "../core/world";
import {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {EntityQuery} from "../core/entityQuery";
import {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import {LocalPosition} from "./localPosition";
import {Parent} from "./parent";
import {Children} from "./children";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import {SceneManager} from "../scene/sceneManager";

const ORIGIN = [0, 0, 0];
const FIRST = 0;

class Doomed extends Component {
}

function listsNamingDeadEntities(world: World): Entity[] {
    const dead: Entity[] = [];
    const type = ComponentType.of(Children);
    for (const archetype of world.archetypes.values()) {
        const column = archetype.getColumn(type);
        if (column === undefined) continue;
        for (let row = 0; row < archetype.entityCountIncludingDisabled; row++) {
            for (const child of (column.get(row) as Children).children) if (!world.entityManager.exists(child)) dead.push(child);
        }
    }
    return dead;
}

describe("Children is right straight after", () => {
    test("command buffer playback that also lists the children by hand keeps that order", () => {
        const {em} = hierarchyWorld();
        const buffer = new EntityCommandBuffer();
        const parent = buffer.createEntity("parent", [new LocalPosition()]);
        const [a, b, c] = ["a", "b", "c"].map(name => buffer.createEntity(name, [new LocalPosition(), new Parent(parent)]));
        buffer.addComponents(parent, [new Children(c, a, b)]);
        buffer.playback(em);
        expect(childrenOf(em, parent)).toEqual([c, a, b]);
    });

    test("a Parent replace that keeps the same parent, which keeps the child's place", () => {
        const {em} = hierarchyWorld();
        const parent = node(em, "parent");
        const [a, b, c] = ["a", "b", "c"].map(name => node(em, name, parent));
        em.setComponent(a, new Parent(parent));
        const buffer = new EntityCommandBuffer();
        buffer.setComponent(b, new Parent(parent));
        buffer.playback(em);
        expect(childrenOf(em, parent)).toEqual([a, b, c]);
    });

    test("a delete, which takes the entity out of its parent's list, directly, through a command buffer or with children of its own", () => {
        const {em} = hierarchyWorld();
        const parent = node(em, "parent");
        const [a, b, c, d] = ["a", "b", "c", "d"].map(name => node(em, name, parent));
        node(em, "grandchild", d);
        em.destroyEntity(b);
        expect(childrenOf(em, parent)).toEqual([a, c, d]);
        em.destroyEntity(d);
        const buffer = new EntityCommandBuffer();
        buffer.destroyEntity(a);
        buffer.playback(em);
        expect(childrenOf(em, parent)).toEqual([c]);
    });

    test("destroyQuery, which takes every deleted child out of its parent's list", () => {
        const {world, em} = hierarchyWorld();
        const parent = node(em, "parent");
        const kept = node(em, "kept", parent);
        for (const name of ["x", "y"]) em.addComponent(node(em, name, parent), new Doomed());
        em.destroyQuery(new EntityQuery(world, [Doomed]));
        expect(childrenOf(em, parent)).toEqual([kept]);
    });

    test("a scene unload, after which no list names an unloaded entity", () => {
        const {world, em} = hierarchyWorld();
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const scenes = new SceneManager(world, registry);
        const persistent = node(em, "persistent");
        const loaded = scenes.loadDocument(parseSceneDocument({
            format: SCENE_DOCUMENT_FORMAT,
            version: SCENE_DOCUMENT_VERSION,
            entities: ["root", "child", "grandchild"].map((name, index) => ({
                id: index + FIRST_SCENE_ENTITY_ID,
                name,
                enabled: true,
                components: {LocalPosition: {xyz: ORIGIN}, ...(index === FIRST ? {} : {Parent: {entity: index - 1 + FIRST_SCENE_ENTITY_ID}})},
            })),
        }));
        const adopted = loaded.entities[loaded.entities.length - 1];
        em.setComponent(adopted, new Parent(persistent));
        scenes.unload(loaded.handle);
        expect(listsNamingDeadEntities(world)).toEqual([]);
        expect(childrenOf(em, persistent)).toEqual([adopted]);
    });
});

describe("a direct write to Parent.entity", () => {
    test("is moved to the new parent's list by the hierarchy sync, and the child's delete then leaves neither list holding it", () => {
        const {tick, em} = hierarchyWorld();
        const old = node(em, "old"), next = node(em, "next");
        const child = node(em, "child", old), other = node(em, "other", old);
        em.getComponent<Parent>(child, Parent)!.entity = next;
        tick();
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[other], [child]]);

        em.getComponent<Parent>(child, Parent)!.entity = old;
        em.destroyEntity(child);
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[other], []]);
    });
});

import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {EntityQuery} from "../core/entityQuery";
import {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import type {EntityManager} from "../core/entityManager";
import {LocalPosition} from "./localPosition";
import {LocalToWorld} from "./localToWorld";
import {Parent} from "./parent";
import {Children} from "./children";
import {TranslationSystemGroup} from "./translationSystemGroup";
import {LocalToWorldSystem} from "./localToWorldSystem";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import {SceneManager} from "../scene/sceneManager";

const SETTLE_TICKS = 4;
const ORIGIN = [0, 0, 0];
const FIRST = 0;

class Doomed extends Component {
}

function makeWorld() {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(TranslationSystemGroup);
    world.getOrCreateSystem(LocalToWorldSystem);
    return {world, root: world.getOrCreateSystem(RootSystemGroup), em: world.entityManager};
}

function node(em: EntityManager, name: string, parentOrNull: Entity | null = null): Entity {
    const components: Component[] = [new LocalPosition(), new LocalToWorld()];
    if (parentOrNull !== null) components.push(new Parent(parentOrNull));
    return em.createEntity(name, components);
}

const childrenOf = (em: EntityManager, parent: Entity) => [...em.getComponent<Children>(parent, Children)?.children ?? []];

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
    test("an entity manager add, in the order the children were parented", () => {
        const {em} = makeWorld();
        const parent = node(em, "parent");
        const first = node(em, "first", parent);
        const later = node(em, "later");
        const second = node(em, "second", parent);
        em.addComponent(later, new Parent(parent));
        expect(childrenOf(em, parent)).toEqual([first, second, later]);
    });

    test("command buffer playback, for a parent created in the same buffer and for one that already existed", () => {
        const {em} = makeWorld();
        const existing = node(em, "existing");
        const buffer = new EntityCommandBuffer();
        const created = buffer.createEntity("created", [new LocalPosition()]);
        const underCreated = [0, 1].map(i => buffer.createEntity(`underCreated${i}`, [new LocalPosition(), new Parent(created)]));
        const underExisting = buffer.createEntity("underExisting", [new LocalPosition(), new Parent(existing)]);
        expect(childrenOf(em, existing)).toEqual([]);
        buffer.playback(em);
        expect(childrenOf(em, created)).toEqual(underCreated);
        expect(childrenOf(em, existing)).toEqual([underExisting]);
    });

    test("command buffer playback that also lists the children by hand keeps that order", () => {
        const {em} = makeWorld();
        const buffer = new EntityCommandBuffer();
        const parent = buffer.createEntity("parent", [new LocalPosition()]);
        const [a, b, c] = ["a", "b", "c"].map(name => buffer.createEntity(name, [new LocalPosition(), new Parent(parent)]));
        buffer.addComponents(parent, [new Children(c, a, b)]);
        buffer.playback(em);
        expect(childrenOf(em, parent)).toEqual([c, a, b]);
    });

    test("a Parent replace, moving the child from the old list to the end of the new one", () => {
        const {em} = makeWorld();
        const old = node(em, "old"), next = node(em, "next");
        const [a, b, c] = ["a", "b", "c"].map(name => node(em, name, old));
        const sibling = node(em, "sibling", next);
        em.setComponent(b, new Parent(next));
        expect(childrenOf(em, old)).toEqual([a, c]);
        expect(childrenOf(em, next)).toEqual([sibling, b]);
    });

    test("a Parent replace that keeps the same parent, which keeps the child's place", () => {
        const {em} = makeWorld();
        const parent = node(em, "parent");
        const [a, b, c] = ["a", "b", "c"].map(name => node(em, name, parent));
        em.setComponent(a, new Parent(parent));
        const buffer = new EntityCommandBuffer();
        buffer.setComponent(b, new Parent(parent));
        buffer.playback(em);
        expect(childrenOf(em, parent)).toEqual([a, b, c]);
    });

    test("a Parent replace through a command buffer", () => {
        const {em} = makeWorld();
        const old = node(em, "old"), next = node(em, "next");
        const child = node(em, "child", old);
        const buffer = new EntityCommandBuffer();
        buffer.setComponent(child, new Parent(next));
        buffer.playback(em);
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[], [child]]);
    });

    test("a child delete, through the entity manager or a command buffer", () => {
        const {em} = makeWorld();
        const parent = node(em, "parent");
        const [a, b, c] = ["a", "b", "c"].map(name => node(em, name, parent));
        em.destroyEntity(b);
        expect(childrenOf(em, parent)).toEqual([a, c]);
        const buffer = new EntityCommandBuffer();
        buffer.destroyEntity(a);
        buffer.playback(em);
        expect(childrenOf(em, parent)).toEqual([c]);
    });

    test("a parent delete, which takes the parent out of its own parent's list", () => {
        const {em} = makeWorld();
        const grandparent = node(em, "grandparent");
        const parent = node(em, "parent", grandparent), uncle = node(em, "uncle", grandparent);
        node(em, "child", parent);
        em.destroyEntity(parent);
        expect(childrenOf(em, grandparent)).toEqual([uncle]);
    });

    test("destroyQuery, which takes every deleted child out of its parent's list", () => {
        const {world, em} = makeWorld();
        const parent = node(em, "parent");
        const kept = node(em, "kept", parent);
        for (const name of ["x", "y"]) em.addComponent(node(em, name, parent), new Doomed());
        em.destroyQuery(new EntityQuery(world, [Doomed]));
        expect(childrenOf(em, parent)).toEqual([kept]);
    });

    test("a scene unload, after which no list names an unloaded entity", () => {
        const {world, em} = makeWorld();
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
        const {root, em} = makeWorld();
        const old = node(em, "old"), next = node(em, "next");
        const child = node(em, "child", old), other = node(em, "other", old);
        em.getComponent<Parent>(child, Parent)!.entity = next;
        for (let i = 0; i < SETTLE_TICKS; i++) root.update();
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[other], [child]]);

        em.getComponent<Parent>(child, Parent)!.entity = old;
        em.destroyEntity(child);
        expect([childrenOf(em, old), childrenOf(em, next)]).toEqual([[other], []]);
    });
});

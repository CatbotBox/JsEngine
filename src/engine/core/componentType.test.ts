import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Component} from "./component";
import {ComponentType} from "./componentType";
import {EntityManager} from "./entityManager";
import {EntityCommandBuffer} from "./entityCommandBuffer";
import type {EntityWriteOptions} from "./entityWriteOptions";
import type {Entity} from "./entity";
import {getOwner} from "./ownership";
import {Parent, ParentTransform} from "../translation/parent";
import {Children} from "../translation/children";

const UNSET_VALUE = 0;
const KEPT_VALUE = 7;

class Plain extends Component {
}

class Leaf extends Component {
}

class Middle extends Component {
    static readonly requires = [Leaf];

    constructor(public value = UNSET_VALUE) {
        super();
    }
}

class Top extends Component {
    static readonly requires = [Middle];
}

type Attachment = { entity: Entity, component: Component, sawLeaf: boolean };

let attachments: Attachment[] = [];

class Observed extends Component {
    static readonly requires = [Leaf];

    static addCompanions(entity: Entity, component: Observed, entityManager: EntityWriteOptions) {
        attachments.push({entity, component, sawLeaf: em.hasComponent(entity, Leaf)});
    }
}

let world: World;
let em: EntityManager;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    em = world.entityManager;
    attachments = [];
});

function typesOf(entity: Entity): readonly ComponentType[] {
    return getOwner(world, entity)!.componentTypes;
}

describe("ComponentType companions", () => {
    test("a type declaring neither requires nor addCompanions has no companions and adds only itself", () => {
        const type = ComponentType.of(Plain);
        expect(type.hasCompanions).toBe(false);
        expect(type.requires).toEqual([]);
        expect(type.addCompanions).toBeUndefined();

        const e = em.createEntity();
        em.addComponent(e, new Plain());

        expect(typesOf(e)).toEqual([type]);
    });

    test("requires and addCompanions are read from the class statics", () => {
        expect(ComponentType.of(Middle).requires).toEqual([Leaf]);
        expect(ComponentType.of(Parent).requires).toEqual([ParentTransform]);
        expect(ComponentType.of(Parent).addCompanions).toBe(Parent.addCompanions);
    });

    test("requires are transitive through EntityManager", () => {
        const e = em.createEntity();
        em.addComponent(e, new Top());

        expect(em.hasComponent(e, Middle)).toBe(true);
        expect(em.hasComponent(e, Leaf)).toBe(true);
    });

    test("requires are transitive through a command buffer", () => {
        const ecb = new EntityCommandBuffer();
        const e = ecb.createEntity(undefined, [new Top()]);

        ecb.playback(em);

        expect(em.hasComponent(e, Middle)).toBe(true);
        expect(em.hasComponent(e, Leaf)).toBe(true);
    });

    test("requires keep a companion the entity already has", () => {
        const e = em.createEntity(undefined, [new Middle(KEPT_VALUE)]);

        em.addComponent(e, new Top());

        expect(em.getComponent<Middle>(e, Middle)!.value).toBe(KEPT_VALUE);
    });

    test("requires keep a companion passed in the same batch", () => {
        const e = em.createEntity(undefined, [new Top(), new Middle(KEPT_VALUE)]);

        expect(em.getComponent<Middle>(e, Middle)!.value).toBe(KEPT_VALUE);
        expect(em.hasComponent(e, Leaf)).toBe(true);
    });

    test("addCompanions runs once on add with the entity and the added instance, after its requires", () => {
        const e = em.createEntity();
        const observed = new Observed();

        em.addComponent(e, observed);
        em.addComponent(e, new Observed());

        expect(attachments).toEqual([{entity: e, component: observed, sawLeaf: true}]);
    });

    test("addCompanions runs again on setComponent with the replacement instance", () => {
        const e = em.createEntity(undefined, [new Observed()]);
        const replacement = new Observed();

        em.setComponent(e, replacement);

        expect(attachments.length).toBe(2);
        expect(attachments[1].component).toBe(replacement);
    });

    test("Parent gives its target Children on add", () => {
        const target = em.createEntity();
        const child = em.createEntity();

        em.addComponent(child, new Parent(target));

        expect(em.hasComponent(child, ParentTransform)).toBe(true);
        expect(em.hasComponent(target, Children)).toBe(true);
    });

    test("replacing Parent through EntityManager.setComponent gives the new target Children", () => {
        const first = em.createEntity();
        const second = em.createEntity();
        const child = em.createEntity(undefined, [new Parent(first)]);

        em.setComponent(child, new Parent(second));

        expect(em.hasComponent(second, Children)).toBe(true);
    });

    test("replacing Parent through a command buffer gives the new target Children", () => {
        const first = em.createEntity();
        const second = em.createEntity();
        const child = em.createEntity(undefined, [new Parent(first)]);
        const ecb = new EntityCommandBuffer();

        ecb.setComponent(child, new Parent(second));
        ecb.playback(em);

        expect(em.getComponent<Parent>(child, Parent)!.entity).toBe(second);
        expect(em.hasComponent(second, Children)).toBe(true);
    });
});

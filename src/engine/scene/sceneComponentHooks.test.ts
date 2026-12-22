import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Component, World} from "../core";
import type {Entity} from "../core";
import {LocalPosition} from "../translation/localPosition";
import {componentSchema} from "./componentSchemaBuilder";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "./sceneDocument";
import type {SceneDocument} from "./sceneDocument";
import {sceneEntitiesInCreationOrder} from "./sceneEntityRows";
import {applySceneInPlace} from "./sceneInPlaceApply";
import {SceneManager} from "./sceneManager";
import {serializeWorld} from "./sceneSerialization";

const ORIGIN = [0, 0, 0];

let log: string[] = [];

class Watched extends Component {
    public label = "";

    static onAdded(world: World, entity: Entity, component: Watched): void {
        log.push(`added ${component.label}`);
    }

    static onRemoved(world: World, entity: Entity, component: Watched): void {
        log.push(`removed ${component.label}`);
    }
}

function registryWithWatched(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registry.register(componentSchema(Watched, "Watched").string("label").build());
    return registry;
}

function watched(label: string): Watched {
    return Object.assign(new Watched(), {label});
}

function documentWithWatched(...labels: readonly string[]): SceneDocument {
    return parseSceneDocument({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: labels.map((label, index) => ({
            id: index + FIRST_SCENE_ENTITY_ID,
            name: label,
            enabled: true,
            components: {
                LocalPosition: {xyz: ORIGIN},
                Watched: {label},
                ...(index === 0 ? {} : {Parent: {entity: FIRST_SCENE_ENTITY_ID}}),
            },
        })),
    });
}

function entityNamed(world: World, name: string): Entity {
    const entity = sceneEntitiesInCreationOrder(world).find(candidate => world.entityManager.nameOf(candidate) === name);
    if (entity === undefined) throw new Error(`no entity named ${name}`);
    return entity;
}

beforeEach(() => {
    log = [];
});

describe("component hooks on scene paths", () => {
    test("loading a scene runs onAdded and unloading it runs onRemoved for every hooked component of its entities", () => {
        const world = new World({platform: new MemoryPlatform()});
        const scenes = new SceneManager(world, registryWithWatched());
        const loaded = scenes.loadDocument(documentWithWatched("root", "child"));
        world.entityManager.addComponent(world.entityManager.createEntity("late", [new LocalPosition()]), watched("unrelated"));
        expect(log.sort()).toEqual(["added child", "added root", "added unrelated"]);

        log = [];
        scenes.unload(loaded.handle);
        expect(log.sort()).toEqual(["removed child", "removed root"]);
    });

    test("an in-place restore runs onRemoved for what play added and onAdded for what it puts back", () => {
        const world = new World({platform: new MemoryPlatform()});
        const registry = registryWithWatched();
        new SceneManager(world, registry).loadDocument(documentWithWatched("root", "child"));
        const snapshot = serializeWorld(world, registry);
        const em = world.entityManager;
        em.removeComponent(entityNamed(world, "child"), Watched);
        em.createEntity("spawnedDuringPlay", [new LocalPosition(), watched("spawned")]);
        em.setComponent(entityNamed(world, "root"), watched("replacedDuringPlay"));

        log = [];
        applySceneInPlace(world, registry, snapshot);
        expect(log.sort()).toEqual(["added child", "removed spawned"]);
        expect(em.getComponent<Watched>(entityNamed(world, "child"), Watched)?.label).toBe("child");
    });
});

import {expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {sceneOf} from "../testing/sceneDocuments";
import {Component, World} from "../core";
import type {Entity} from "../core";
import {componentSchema} from "./componentSchemaBuilder";
import {applySceneInPlace} from "./sceneInPlaceApply";
import {SceneManager} from "./sceneManager";
import {serializeWorld} from "./sceneSerialization";

let log: string[] = [];

class Watched extends Component {
    public static readonly schema = componentSchema(Watched, "Watched").string("label").build();
    public label = "";

    static onAdded(world: World, entity: Entity, component: Watched): void {
        log.push(`added ${component.label}`);
    }

    static onRemoved(world: World, entity: Entity, component: Watched): void {
        log.push(`removed ${component.label}`);
    }
}

function watched(label: string): Watched {
    return Object.assign(new Watched(), {label});
}

function loggedSince(): string[] {
    const logged = log.sort();
    log = [];
    return logged;
}

test("loading, restoring in place and unloading a scene run the hooks of exactly the components they add and remove", () => {
    const world = new World({platform: new MemoryPlatform()}), registry = engineRegistry(), entities = world.entityManager;
    registry.registerComponentClass(Watched);
    const scenes = new SceneManager(world, registry);
    const {entities: [root, child]} = scenes.loadDocument(sceneOf({components: {Watched: {label: "root"}}}, {components: {Watched: {label: "child"}, Parent: {entity: 1}}}));
    expect(loggedSince()).toEqual(["added child", "added root"]);

    const snapshot = serializeWorld(world, registry);
    entities.removeComponent(child, Watched);
    entities.createEntity("spawned during play", [watched("spawned")]);
    entities.setComponent(root, watched("replaced during play"));
    loggedSince();
    applySceneInPlace(world, registry, snapshot);
    expect(loggedSince()).toEqual(["added child", "removed spawned"]);
    expect(entities.getComponent<Watched>(child, Watched)?.label).toBe("child");

    entities.createEntity("persistent", [watched("persistent")]);
    loggedSince();
    scenes.unload(scenes.active()!);
    expect(loggedSince()).toEqual(["removed child", "removed root"]);
});

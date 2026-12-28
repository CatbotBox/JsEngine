import {System} from "../core";
import type {World} from "../core";
import {engineRegistry} from "../testing/engineRegistry";
import {describe, expect, test} from "../testing/harness";
import {sceneOf} from "../testing/sceneDocuments";
import {createUiTestWorld} from "../testing/uiTestRig";
import {PrefabAsset} from "./prefabAsset";
import {prefabSpawnerOf} from "./prefabSpawner";
import {platformSceneAssetLoader} from "./sceneAssets";
import {deserializeInto} from "./sceneDeserialization";
import {sceneEntitiesInCreationOrder} from "./sceneEntityRows";
import {serializeWorld} from "./sceneSerialization";
import {SpawnedPiece} from "./spawnedPiece";

const SCREEN_WIDTH = 10;
const SCREEN_HEIGHT = 5;
const CLOCK_ENTITIES = 2;
const CLOCK = new PrefabAsset("clock.prefab.json", sceneOf({name: "clock", components: {UiText: {text: "0:00"}}}, {name: "hand", components: {Parent: {entity: 1}, UiText: {}}}));

class HudSystem extends System {
    public readonly clock = new SpawnedPiece(this, "clock");
    public readonly banner = new SpawnedPiece(this, "banner");

    onUpdate(): void {
    }
}

interface Hud {
    readonly world: World;
    readonly system: HudSystem;
}

function startHud(): Hud {
    const {world} = createUiTestWorld([HudSystem], SCREEN_WIDTH, SCREEN_HEIGHT);
    prefabSpawnerOf(world, engineRegistry(), platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
    return {world, system: world.getOrCreateSystem(HudSystem)};
}

function reloaded({world}: Hud): Hud {
    const next = startHud();
    deserializeInto(next.world, engineRegistry(), serializeWorld(world, engineRegistry()).document);
    return next;
}

describe("a spawned piece", () => {
    test("is known from the moment it is spawned until it is destroyed", () => {
        const {world, system: {clock}} = startHud();
        expect(clock.exists).toBe(false);
        const {root, entities} = clock.spawn(CLOCK);
        expect([clock.entity, clock.exists]).toEqual([root, false]);
        world.step();
        expect([clock.entity, clock.exists]).toEqual([root, true]);
        clock.destroy();
        expect(clock.exists).toBe(false);
        world.step();
        expect(entities.some(entity => world.entityManager.exists(entity))).toBe(false);
    });

    test("leaves nothing behind when it is destroyed before it appeared", () => {
        const {world, system: {clock}} = startHud(), {entities} = clock.spawn(CLOCK);
        clock.destroy();
        world.step();
        expect([clock.exists, entities.some(entity => world.entityManager.exists(entity))]).toEqual([false, false]);
    });

    test("is found by its name after a reload, also while it is hidden, and no other piece takes it", () => {
        const before = startHud();
        const {root} = before.system.clock.spawn(CLOCK);
        before.world.step();
        before.world.entityManager.setEnabledState(root, false);
        const {world, system: {banner, clock}} = reloaded(before), found = clock.entity, others = sceneEntitiesInCreationOrder(world).length - CLOCK_ENTITIES;
        expect([banner.exists, clock.exists, world.entityManager.nameOf(found)]).toEqual([false, true, "clock"]);
        clock.destroy();
        world.step();
        expect([clock.exists, sceneEntitiesInCreationOrder(world).length]).toEqual([false, others]);
    });
});

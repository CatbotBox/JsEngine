import {EntityQuery} from "../core";
import type {Entity, System, SystemCtor, World} from "../core";
import {ScreenSize} from "../rendering/screenSize";
import type {SceneAssetLoader} from "../scene/sceneAssets";
import {engineRegistry} from "./engineRegistry";
import {componentOf, createUiTestWorld} from "./uiTestRig";
import type {UiTestWorld} from "./uiTestRig";
import {carryWorldOver} from "./worldRoundTrip";

const UNNAMED = "";

export function reloadUiWorld(from: World, {world, entityManager, screenSize: {x, y}}: UiTestWorld, assets?: SceneAssetLoader): UiTestWorld {
    carryWorldOver(engineRegistry(), from, world, assets);
    const camera = new EntityQuery(world, [ScreenSize]).getSingleton({}, {includeEntity: true}).entity, screenSize = componentOf(entityManager, camera, ScreenSize);
    screenSize.x = x;
    screenSize.y = y;
    return {world, entityManager, camera, screenSize};
}

export function reloadedUiWorld(from: World, systems: readonly SystemCtor<System>[], screenWidth: number, screenHeight: number): UiTestWorld {
    return reloadUiWorld(from, createUiTestWorld(systems, screenWidth, screenHeight));
}

export function entitiesByName(world: World): ReadonlyMap<string, readonly Entity[]> {
    const entities = new Map<string, Entity[]>();
    new EntityQuery(world, []).stream({}, {includeEntity: true, includeDisabled: true}).consume(({entity}) => {
        const name = world.entityManager.nameOf(entity) ?? UNNAMED, named = entities.get(name);
        if (named === undefined) entities.set(name, [entity]);
        else named.push(entity);
    });
    return entities;
}

export function entityCounts(world: World): {readonly [name: string]: number} {
    return Object.fromEntries([...entitiesByName(world)].map(([name, entities]) => [name, entities.length]));
}

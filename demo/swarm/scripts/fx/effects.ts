import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor, World} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "@jsengine/engine/scene";
import {FollowsShip} from "./fxComponents";
import {SWARM_CONFIG_FILE} from "../session";
import type {ShockwaveVariant} from "../../generated/config";

const SHOCKWAVES_FIELD = "SwarmConfig.bomb.shockwaves";
const FOLLOWER_ROWS = {read: {follows: FollowsShip}, write: {position: LocalPosition}};

export function spawnEffectAt(buffer: EntityCommandBuffer, world: World, prefab: PrefabAsset | undefined, field: string, x: number, y: number): SpawnedPrefab {
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, requirePrefab(prefab, field, SWARM_CONFIG_FILE));
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    return spawned;
}

export function spawnShipEffect(buffer: EntityCommandBuffer, world: World, prefab: PrefabAsset | undefined, field: string, ship: Entity, x: number, y: number): void {
    spawnEffectAt(buffer, world, prefab, field, x, y).rootComponent(FollowsShip).ship = ship;
}

export function shockwaveFor(variants: readonly ShockwaveVariant[], radiusUnits: number): ShockwaveVariant {
    if (variants.length === 0) throw new Error(`${SHOCKWAVES_FIELD} is empty: list at least one shockwave prefab with its radius in ${SWARM_CONFIG_FILE}`);
    let closest = variants[0];
    for (const variant of variants) {
        if (Math.abs(variant.radiusUnits - radiusUnits) < Math.abs(closest.radiusUnits - radiusUnits)) closest = variant;
    }
    return closest;
}

export class FollowsShipSystem extends System {
    private _followers = this.createEntityQuery([FollowsShip, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._followers);
    }

    onUpdate(): void {
        this._followers.stream(FOLLOWER_ROWS).consume(({follows, position}) => {
            const ship = this.world.entityManager.getComponent<LocalPosition>(follows.ship, LocalPosition);
            if (ship === undefined || (ship.x === position.x && ship.y === position.y)) return Unchanged;
            position.x = ship.x;
            position.y = ship.y;
            return undefined;
        });
    }
}

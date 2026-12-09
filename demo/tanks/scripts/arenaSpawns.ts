import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {GhostOwner} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/config";
import type {CratePoint, TankSpawnPoint} from "../generated/config";
import {Tank} from "./components";
import {offlineTagsOf, TANKS_CONFIG_FILE, ticksOf} from "./session";

const TANK_PREFAB_FIELD = "TanksConfig.tankPrefab";
const CRATE_PREFAB_FIELD = "TanksConfig.cratePrefab";
const ROUND_PREFAB_FIELD = "TanksConfig.roundPrefab";

function spawnTagged(world: World, buffer: EntityCommandBuffer, prefab: PrefabAsset): SpawnedPrefab {
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, prefab);
    buffer.addComponents(spawned.root, offlineTagsOf(world));
    return spawned;
}

function placed(spawned: SpawnedPrefab, x: number, y: number): SpawnedPrefab {
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    return spawned;
}

export function spawnTank(world: World, buffer: EntityCommandBuffer, ownerId: number, playerNumber: number, point: TankSpawnPoint): SpawnedPrefab {
    const config = world.resources.get(TanksConfig), prefab = requirePrefab(config.tankPrefab, TANK_PREFAB_FIELD, TANKS_CONFIG_FILE);
    const spawned = placed(spawnTagged(world, buffer, prefab), point.xUnits, point.yUnits);
    const tank = spawned.rootComponent(Tank);
    tank.spawnXUnits = point.xUnits;
    tank.spawnYUnits = point.yUnits;
    tank.heading = tank.spawnHeading = point.heading;
    tank.playerNumber = playerNumber;
    tank.protectedUntilTick = world.time.tickCount + ticksOf(world, config.tank.spawnProtectionMs);
    spawned.rootComponent(GhostOwner).connectionId = ownerId;
    return spawned;
}

export function spawnCrates(world: World, buffer: EntityCommandBuffer, points: readonly CratePoint[]): void {
    const prefab = requirePrefab(world.resources.get(TanksConfig).cratePrefab, CRATE_PREFAB_FIELD, TANKS_CONFIG_FILE);
    for (const point of points) placed(spawnTagged(world, buffer, prefab), point.xUnits, point.yUnits);
}

export function spawnRound(world: World, buffer: EntityCommandBuffer): void {
    spawnTagged(world, buffer, requirePrefab(world.resources.get(TanksConfig).roundPrefab, ROUND_PREFAB_FIELD, TANKS_CONFIG_FILE));
}

import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {GhostOwner} from "@jsengine/engine/network";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../generated/resources";
import type {CratePoint, TankSpawnPoint} from "../generated/resources";
import {Crate, Tank} from "./components";
import {crateVariantAt} from "./crateVariants";
import {noiseKeyOf} from "./seededNoise";
import {offlineTagsOf, TANKS_CONFIG_FILE, ticksOf} from "./session";
import {equipKind, tankKindAt} from "./tankKinds";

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

export interface TankCrew {
    readonly ownerId: number;
    readonly playerNumber: number;
    readonly team: number;
    readonly kind: number;
}

export function spawnTank(world: World, buffer: EntityCommandBuffer, crew: TankCrew, point: TankSpawnPoint, protectionMs: number): SpawnedPrefab {
    const config = world.resources.get(TanksConfig);
    const prefab = tankKindAt(config, crew.kind).prefab ?? requirePrefab(config.tankPrefab, TANK_PREFAB_FIELD, TANKS_CONFIG_FILE);
    const spawned = placed(spawnTagged(world, buffer, prefab), point.xUnits, point.yUnits);
    const tank = spawned.rootComponent(Tank);
    tank.spawnXUnits = point.xUnits;
    tank.spawnYUnits = point.yUnits;
    tank.heading = tank.spawnHeading = point.heading;
    tank.playerNumber = crew.playerNumber;
    tank.team = crew.team;
    tank.protectedUntilTick = world.time.tickCount + ticksOf(world, protectionMs);
    equipKind(config, tank, crew.kind);
    const ownerId = crew.ownerId;
    spawned.rootComponent(GhostOwner).connectionId = ownerId;
    return spawned;
}

export function spawnCrates(world: World, buffer: EntityCommandBuffer, points: readonly CratePoint[], noiseGroup: number): void {
    const prefab = requirePrefab(world.resources.get(TanksConfig).cratePrefab, CRATE_PREFAB_FIELD, TANKS_CONFIG_FILE);
    points.forEach((point, ordinal) => {
        const crate = placed(spawnTagged(world, buffer, prefab), point.xUnits, point.yUnits).rootComponent(Crate);
        crate.variant = crateVariantAt(point.xUnits, point.yUnits);
        crate.noiseKey = noiseKeyOf(noiseGroup, ordinal);
    });
}

export function spawnRound(world: World, buffer: EntityCommandBuffer): void {
    spawnTagged(world, buffer, requirePrefab(world.resources.get(TanksConfig).roundPrefab, ROUND_PREFAB_FIELD, TANKS_CONFIG_FILE));
}

export function spawnArenaPrefab(world: World, buffer: EntityCommandBuffer, prefab: PrefabAsset, x: number, y: number): SpawnedPrefab {
    return placed(spawnTagged(world, buffer, prefab), x, y);
}

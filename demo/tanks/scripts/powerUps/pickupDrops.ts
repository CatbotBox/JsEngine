import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import {TanksConfig} from "../../generated/resources";
import type {PowerUpKind, PowerUpsConfig} from "../../generated/resources";
import {Pickup} from "../components";
import {spawnArenaPrefab} from "../arenaSpawns";
import {seededNoiseOf} from "../seededNoise";
import {TANKS_CONFIG_FILE, ticksOf} from "../session";
import {powerUpKindAt} from "./powerUps";

export const NO_DROP = -1;

const PICKUP_PREFAB_FIELD = "TanksConfig.powerUps.kinds[].prefab";
const KIND_ROLL_SEED_OFFSET = 1;
const NO_WEIGHT = 0;

function weightOf(kind: PowerUpKind): number {
    return Math.max(NO_WEIGHT, kind.dropWeight);
}

function weightedKindOf(kinds: readonly PowerUpKind[], roll: number): number {
    let total = NO_WEIGHT;
    for (const kind of kinds) total += weightOf(kind);
    if (total <= NO_WEIGHT) return NO_DROP;
    let left = roll * total, chosen = NO_DROP;
    for (let kind = 0; kind < kinds.length; kind++) {
        if (weightOf(kinds[kind]) <= NO_WEIGHT) continue;
        chosen = kind;
        left -= weightOf(kinds[kind]);
        if (left < NO_WEIGHT) break;
    }
    return chosen;
}

export function pickupDropOf(powerUps: PowerUpsConfig, crateNoiseKey: number, tick: number): number {
    if (seededNoiseOf(powerUps.randomSeed, crateNoiseKey, tick) >= powerUps.dropChance) return NO_DROP;
    return weightedKindOf(powerUps.kinds, seededNoiseOf(powerUps.randomSeed + KIND_ROLL_SEED_OFFSET, crateNoiseKey, tick));
}

export function dropPickup(world: World, buffer: EntityCommandBuffer, kind: number, serial: number, x: number, y: number): void {
    const config = world.resources.get(TanksConfig), prefab = requirePrefab(powerUpKindAt(config, kind).prefab, PICKUP_PREFAB_FIELD, TANKS_CONFIG_FILE);
    const pickup = spawnArenaPrefab(world, buffer, prefab, x, y).rootComponent(Pickup);
    pickup.kind = kind;
    pickup.serial = serial;
    pickup.expiryTick = world.time.tickCount + ticksOf(world, config.powerUps.lifetimeMs);
}

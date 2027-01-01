import type {Component} from "@jsengine/engine/core";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {Explosive, Homing, Needle, Ricochet} from "../combat/combatComponents";
import {Ship} from "./shipComponents";
import type {MagazineConfig, WeaponConfig} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";
import type {ShipLoadout} from "../augments/shipLoadout";

const ONE_SHOT = 1;
const JITTER_SEED = 0x9e3779b9;
const JITTER_TICK_FACTOR = 0x85ebca6b;
const JITTER_OWNER_FACTOR = 0xc2b2ae35;
const JITTER_ORDINAL_FACTOR = 0x27d4eb2f;
const JITTER_MIX_SHIFT = 16;
const UINT32_RANGE = 2 ** 32;
const BULLET_FIELD = "SwarmConfig.weapon.bullet";
const HEAVY_BULLET_FIELD = "SwarmConfig.weapon.heavyBullet";
const NEEDLE_BULLET_FIELD = "SwarmConfig.weapon.needleBullet";

function mixedBits(value: number): number {
    const mixed = Math.imul(value ^ (value >>> JITTER_MIX_SHIFT), JITTER_TICK_FACTOR);
    return mixed ^ (mixed >>> JITTER_MIX_SHIFT);
}

export function shotUnitOf(tick: number, ownerId: number, ordinal: number): number {
    const seeded = Math.imul(tick, JITTER_TICK_FACTOR) ^ Math.imul(ownerId, JITTER_OWNER_FACTOR) ^ Math.imul(ordinal, JITTER_ORDINAL_FACTOR) ^ JITTER_SEED;
    return (mixedBits(mixedBits(seeded)) >>> 0) / UINT32_RANGE;
}

export function bulletBehavioursOf(loadout: ShipLoadout, weapon: WeaponConfig): Component[] {
    const behaviours: Component[] = [];
    if (loadout.ricochetBounces > 0) {
        const ricochet = new Ricochet();
        ricochet.remainingBounces = loadout.ricochetBounces;
        behaviours.push(ricochet);
    }
    if (loadout.homingTurnRadPerSecond > 0) {
        const homing = new Homing();
        homing.turnRadPerSecond = loadout.homingTurnRadPerSecond;
        homing.searchRadiusUnits = weapon.homingSearchRadiusUnits;
        behaviours.push(homing);
    }
    if (loadout.explosionRadiusUnits > 0) {
        const explosive = new Explosive();
        explosive.radiusUnits = loadout.explosionRadiusUnits;
        explosive.damage = weapon.explosionDamage;
        behaviours.push(explosive);
    }
    if (loadout.needleStacks > 0) {
        const needle = new Needle();
        needle.damageLossPerHit = weapon.needleDamageLossPerHit;
        behaviours.push(needle);
    }
    return behaviours;
}

export function fireRateOf(ship: Ship, loadout: ShipLoadout, magazine: MagazineConfig): number {
    if (loadout.magazineCapacity <= 0) return loadout.fireRateShotsPerSecond;
    const multiplier = ship.magazineShots >= ONE_SHOT ? magazine.loadedFireRateMultiplier : magazine.emptyFireRateMultiplier;
    return loadout.fireRateShotsPerSecond * multiplier;
}

export function bulletPrefabOf(weapon: WeaponConfig, loadout: ShipLoadout): PrefabAsset {
    if (loadout.needleStacks > 0) return requirePrefab(weapon.needleBullet, NEEDLE_BULLET_FIELD, SWARM_CONFIG_FILE);
    if (loadout.firesHeavyBullets) return requirePrefab(weapon.heavyBullet, HEAVY_BULLET_FIELD, SWARM_CONFIG_FILE);
    return requirePrefab(weapon.bullet, BULLET_FIELD, SWARM_CONFIG_FILE);
}

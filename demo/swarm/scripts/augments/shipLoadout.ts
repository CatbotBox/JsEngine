import type {World} from "@jsengine/engine/core";
import {Lifetime} from "@jsengine/engine/motion";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {Bullet} from "../combat/combatComponents";
import {SwarmConfig} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";

const RAD_PER_DEGREE = Math.PI / 180;
const UNSCALED = 1;
const MIN_LIVES = 1;
const BULLET_PREFAB_FIELD = "SwarmConfig.weapon.bullet";

export class ShipLoadout {
    public fireRateShotsPerSecond = 0;
    public bulletsPerShot: Int = 0;
    public fanSpacingRad = 0;
    public bulletDamage: Int = 0;
    public firesHeavyBullets = false;
    public bulletSpeedUnitsPerSecond = 0;
    public bulletLifetimeMs = 0;
    public aimJitterRad = 0;
    public rearShots: Int = 0;
    public magazineCapacity: Int = 0;
    public ricochetBounces: Int = 0;
    public homingTurnRadPerSecond = 0;
    public explosionRadiusUnits = 0;
    public needleStacks: Int = 0;
    public moveSpeedUnitsPerSecond = 0;
    public enemySpeedMultiplier = UNSCALED;
    public bombRadiusUnits = 0;
    public maxBombs: Int = 0;
    public bombEarnedEveryWaves: Int = 0;
    public maxLives: Int = 0;
}

interface BulletDefaults {
    readonly damage: number;
    readonly lifetimeMs: number;
}

export function bulletDefaultsOf(world: World, config: SwarmConfig): BulletDefaults {
    const template = world.resources.get(PrefabSpawner).templateOf(requirePrefab(config.weapon.bullet, BULLET_PREFAB_FIELD, SWARM_CONFIG_FILE));
    const bullet = template.rootComponentDefaults(Bullet), lifetime = template.rootComponentDefaults(Lifetime);
    if (bullet === undefined || lifetime === undefined) throw new Error(`${BULLET_PREFAB_FIELD} "${template.sourcePath}" needs Bullet and Lifetime on its root entity`);
    return {damage: bullet.remainingDamage, lifetimeMs: lifetime.durationMs};
}

export function resetToBase(loadout: ShipLoadout, config: SwarmConfig, bullet: BulletDefaults): void {
    const {weapon, ship, bomb} = config;
    loadout.fireRateShotsPerSecond = weapon.fireRateShotsPerSecond;
    loadout.bulletsPerShot = weapon.bulletsPerShot;
    loadout.fanSpacingRad = weapon.fanSpacingDegrees * RAD_PER_DEGREE;
    loadout.bulletDamage = bullet.damage;
    loadout.bulletSpeedUnitsPerSecond = weapon.bulletSpeedUnitsPerSecond;
    loadout.bulletLifetimeMs = bullet.lifetimeMs;
    loadout.aimJitterRad = weapon.aimJitterDegrees * RAD_PER_DEGREE;
    loadout.rearShots = weapon.rearShots;
    loadout.magazineCapacity = weapon.magazine.capacity;
    loadout.ricochetBounces = weapon.ricochetBounces;
    loadout.homingTurnRadPerSecond = weapon.homingTurnDegreesPerSecond * RAD_PER_DEGREE;
    loadout.explosionRadiusUnits = weapon.explosionRadiusUnits;
    loadout.needleStacks = weapon.needleStacks;
    loadout.moveSpeedUnitsPerSecond = ship.speedUnitsPerSecond;
    loadout.enemySpeedMultiplier = UNSCALED;
    loadout.bombRadiusUnits = bomb.radiusUnits;
    loadout.maxBombs = bomb.maxBombs;
    loadout.bombEarnedEveryWaves = bomb.earnedEveryWaves;
    loadout.maxLives = ship.startLives;
}

export function finish(loadout: ShipLoadout, config: SwarmConfig, bullet: BulletDefaults): void {
    loadout.maxLives = Math.max(MIN_LIVES, loadout.maxLives);
    loadout.bulletDamage = Math.max(config.weapon.minBulletDamage, loadout.bulletDamage);
    loadout.firesHeavyBullets = loadout.bulletDamage >= bullet.damage + config.weapon.heavyBulletExtraDamage;
}

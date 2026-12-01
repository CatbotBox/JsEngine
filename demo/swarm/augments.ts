import {System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {PrefabSpawner} from "@jsengine/engine/scene";
import {Lifetime} from "@jsengine/engine/motion";
import {augmentChoiceActionsOf, swarmActionsOf} from "./actions";
import {Bullet} from "./components";
import {spawnEffect} from "./effects";
import {AUGMENT_CHOICE_PRIORITY} from "./frameOrder";
import {ShipLoadout, SwarmPhase, SwarmState} from "./resources";
import {commandBufferOf, randomOf, requirePrefab} from "./simulation";
import {SWARM_CONFIG_FILE, SwarmConfig, UNSCALED} from "./config";

const RAD_PER_DEGREE = Math.PI / 180;
const MIN_LIVES = 1;
const NOT_PICKED = 0;
const ONE_PICK = 1;
const NO_CHOICES = 0;

interface BulletDefaults {
    readonly damage: number;
    readonly lifetimeMs: number;
}

function bulletDefaultsOf(world: World, config: SwarmConfig): BulletDefaults {
    const template = world.resources.get(PrefabSpawner).templateOf(requirePrefab(config.weapon.bullet, "weapon.bullet"));
    const bullet = template.rootComponentDefaults(Bullet), lifetime = template.rootComponentDefaults(Lifetime);
    if (bullet === undefined || lifetime === undefined) throw new Error(`SwarmConfig.weapon.bullet "${template.sourcePath}" needs Bullet and Lifetime on its root entity`);
    return {damage: bullet.remainingDamage, lifetimeMs: lifetime.durationMs};
}

function resetToBase(loadout: ShipLoadout, config: SwarmConfig, bullet: BulletDefaults): void {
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

export function recomputeShipLoadout(world: World, state: SwarmState): ShipLoadout {
    const config = world.resources.get(SwarmConfig);
    const loadout = world.resources.getOrCreate(ShipLoadout);
    const bullet = bulletDefaultsOf(world, config);
    resetToBase(loadout, config, bullet);
    config.augments.list.forEach((augment, index) => {
        const picks = state.augmentPicks[index] ?? NOT_PICKED;
        if (picks === NOT_PICKED) return;
        loadout.fireRateShotsPerSecond *= augment.fireRateMultiplier ** picks;
        loadout.bulletsPerShot += augment.bulletsPerShotAdded * picks;
        loadout.fanSpacingRad *= augment.fanSpacingMultiplier ** picks;
        loadout.bulletDamage += augment.bulletDamageAdded * picks;
        loadout.bulletSpeedUnitsPerSecond *= augment.bulletSpeedMultiplier ** picks;
        loadout.bulletLifetimeMs *= augment.bulletLifetimeMultiplier ** picks;
        loadout.aimJitterRad += augment.aimJitterDegreesAdded * RAD_PER_DEGREE * picks;
        loadout.rearShots += augment.rearShotsAdded * picks;
        loadout.magazineCapacity += augment.magazineCapacityAdded * picks;
        loadout.ricochetBounces += augment.ricochetBouncesAdded * picks;
        loadout.homingTurnRadPerSecond += augment.homingTurnDegreesPerSecondAdded * RAD_PER_DEGREE * picks;
        loadout.explosionRadiusUnits += augment.explosionRadiusAdded * picks;
        loadout.needleStacks += augment.needleStacksAdded * picks;
        loadout.moveSpeedUnitsPerSecond *= augment.moveSpeedMultiplier ** picks;
        loadout.enemySpeedMultiplier *= augment.enemySpeedMultiplier ** picks;
        loadout.bombRadiusUnits *= augment.bombRadiusMultiplier ** picks;
        loadout.maxBombs += augment.maxBombsAdded * picks;
        loadout.bombEarnedEveryWaves += augment.bombEarnedEveryWavesAdded * picks;
        loadout.maxLives += augment.maxLivesAdded * picks;
    });
    loadout.maxLives = Math.max(MIN_LIVES, loadout.maxLives);
    loadout.bulletDamage = Math.max(config.weapon.minBulletDamage, loadout.bulletDamage);
    loadout.firesHeavyBullets = loadout.bulletDamage >= bullet.damage + config.weapon.heavyBulletExtraDamage;
    return loadout;
}

export function startShipLoadout(world: World, state: SwarmState): ShipLoadout {
    state.augmentPicks = world.resources.get(SwarmConfig).augments.list.map(() => NOT_PICKED);
    state.augmentChoices = [];
    const loadout = recomputeShipLoadout(world, state);
    state.lives = loadout.maxLives;
    state.magazineShots = loadout.magazineCapacity;
    return loadout;
}

export function offerAugments(world: World, state: SwarmState): void {
    const augments = world.resources.get(SwarmConfig).augments;
    const pool = augments.list.map((_, index) => index);
    const count = Math.min(augments.choices, pool.length);
    if (count <= NO_CHOICES) throw new Error(`SwarmConfig.augments offers no choices: set "choices" and list augments in ${SWARM_CONFIG_FILE}`);
    const random = randomOf(world);
    for (let i = 0; i < count; i++) {
        const swap = i + random.indexBelow(pool.length - i);
        [pool[i], pool[swap]] = [pool[swap], pool[i]];
    }
    state.augmentChoices = pool.slice(0, count);
    state.phase = SwarmPhase.Choosing;
}

export function pickAugment(world: World, state: SwarmState, choice: number): void {
    const index = state.augmentChoices[choice];
    const augment = world.resources.get(SwarmConfig).augments.list[index];
    state.augmentPicks[index] = (state.augmentPicks[index] ?? NOT_PICKED) + ONE_PICK;
    const loadout = recomputeShipLoadout(world, state);
    state.lives = Math.min(loadout.maxLives, Math.max(MIN_LIVES, state.lives + augment.livesAdded));
    state.bombs = Math.min(state.bombs, loadout.maxBombs);
    state.magazineShots = loadout.magazineCapacity;
    state.augmentChoices = [];
    state.phase = SwarmPhase.Playing;
    spawnEffect(commandBufferOf(world), world, "augmentPicked", state.shipX, state.shipY);
}

export function augmentsOwned(state: SwarmState): number {
    let owned = 0;
    for (const picks of state.augmentPicks) owned += picks;
    return owned;
}

export class AugmentChoiceSystem extends System {
    private _choiceActions!: readonly InputAction[];

    override priority(): number {
        return AUGMENT_CHOICE_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._choiceActions = augmentChoiceActionsOf(swarmActionsOf(this.world));
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Choosing) return;
        const choices = state.augmentChoices.length;
        if (choices > this._choiceActions.length) {
            throw new Error(`SwarmConfig.augments.choices offers ${choices} augments but there are only ${this._choiceActions.length} choice keys: lower "choices" in ${SWARM_CONFIG_FILE}`);
        }
        const input = this.world.resources.get(Input);
        for (let choice = 0; choice < choices; choice++) {
            if (!input.actionPressed(this._choiceActions[choice])) continue;
            pickAugment(this.world, state, choice);
            return;
        }
    }
}

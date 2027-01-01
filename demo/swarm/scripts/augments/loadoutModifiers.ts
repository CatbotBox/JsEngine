import type {Int} from "@jsengine/engine/scene";
import {SwarmConfig} from "../../generated/resources";
import type {AugmentConfig, ShipModel} from "../../generated/resources";
import {ShipLoadout} from "./shipLoadout";
import {augmentIndexNamed, picksOf} from "./augmentPicks";

const RAD_PER_DEGREE = Math.PI / 180;
const NOT_PICKED = 0;

export function applyShipModel(loadout: ShipLoadout, model: ShipModel): void {
    loadout.fireRateShotsPerSecond *= model.fireRateMultiplier;
    loadout.moveSpeedUnitsPerSecond *= model.moveSpeedMultiplier;
    loadout.bombRadiusUnits *= model.bombRadiusMultiplier;
    loadout.maxLives += model.maxLivesAdded;
}

function applyAugment(loadout: ShipLoadout, augment: AugmentConfig, picks: number): void {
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
}

export function applyPicks(loadout: ShipLoadout, config: SwarmConfig, picks: readonly Int[]): void {
    const augments = config.augments.list;
    for (let i = 0; i < augments.length; i++) {
        const count = picksOf(picks, i);
        if (count !== NOT_PICKED) applyAugment(loadout, augments[i], count);
    }
}

export function applyStartingAugments(loadout: ShipLoadout, config: SwarmConfig, model: ShipModel): void {
    const augments = config.augments.list;
    for (const starting of model.startingAugments) applyAugment(loadout, augments[augmentIndexNamed(config, starting.augment)], starting.picks);
}

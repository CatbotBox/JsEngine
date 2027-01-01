import type {AugmentConfig} from "../../../demo/swarm/generated/resources";
import type {ShipLoadout} from "../../../demo/swarm/scripts/augments/shipLoadout";
import type {BotRandom} from "./botRandom";
import {AugmentPolicyKind} from "./runTypes";
import type {AugmentPolicy} from "./runTypes";

export const AugmentAction = {
    Pick: "pick",
    Reroll: "reroll",
    Skip: "skip",
} as const;

export type AugmentAction = typeof AugmentAction[keyof typeof AugmentAction];

export interface AugmentChoice {
    readonly action: AugmentAction;
    readonly choice: number;
}

const NO_CHOICE = -1;
const NOT_FOUND = -1;
const RAD_PER_DEGREE = Math.PI / 180;
const FIRE_RATE_WEIGHT = 1;
const BULLETS_WEIGHT = 0.8;
const DAMAGE_WEIGHT = 0.7;
const BULLET_SPEED_WEIGHT = 0.2;
const RANGE_WEIGHT = 0.15;
const JITTER_WEIGHT_PER_DEGREE = 0.02;
const REAR_WEIGHT = 0.3;
const RICOCHET_WEIGHT = 0.15;
const HOMING_WEIGHT_PER_RAD = 0.1;
const EXPLOSION_WEIGHT_PER_UNIT = 0.08;
const NEEDLE_WEIGHT = 0.3;
const MOVE_WEIGHT = 1;
const ENEMY_SPEED_WEIGHT = 1.5;
const BOMB_RADIUS_WEIGHT = 0.3;
const BOMB_EARN_WEIGHT = 0.2;
const MAX_LIFE_WEIGHT = 0.2;
const LIFE_WEIGHT = 0.5;
const MAGAZINE_WEIGHT = 0.05;
const REROLL_BELOW_SCORE = 0.05;
const SKIP_BELOW_SCORE = 0;

export function greedyScoreOf(augment: AugmentConfig, loadout: ShipLoadout): number {
    const bullets = Math.max(1, loadout.bulletsPerShot), damage = Math.max(1, loadout.bulletDamage);
    return Math.log(augment.fireRateMultiplier) * FIRE_RATE_WEIGHT
        + Math.log((bullets + augment.bulletsPerShotAdded) / bullets) * BULLETS_WEIGHT
        + augment.bulletDamageAdded / damage * DAMAGE_WEIGHT
        + Math.log(augment.bulletSpeedMultiplier) * BULLET_SPEED_WEIGHT
        + Math.log(augment.bulletLifetimeMultiplier) * RANGE_WEIGHT
        - augment.aimJitterDegreesAdded * JITTER_WEIGHT_PER_DEGREE
        + augment.rearShotsAdded / bullets * REAR_WEIGHT
        + augment.ricochetBouncesAdded * RICOCHET_WEIGHT
        + augment.homingTurnDegreesPerSecondAdded * RAD_PER_DEGREE * HOMING_WEIGHT_PER_RAD
        + augment.explosionRadiusAdded * EXPLOSION_WEIGHT_PER_UNIT
        + augment.needleStacksAdded * NEEDLE_WEIGHT
        + Math.log(augment.moveSpeedMultiplier) * MOVE_WEIGHT
        - Math.log(augment.enemySpeedMultiplier) * ENEMY_SPEED_WEIGHT
        + Math.log(augment.bombRadiusMultiplier) * BOMB_RADIUS_WEIGHT
        - augment.bombEarnedEveryWavesAdded * BOMB_EARN_WEIGHT
        + augment.maxLivesAdded * MAX_LIFE_WEIGHT
        + augment.livesAdded * LIFE_WEIGHT
        + Math.sign(augment.magazineCapacityAdded) * MAGAZINE_WEIGHT;
}

function greedyChoice(offered: readonly number[], list: readonly AugmentConfig[], loadout: ShipLoadout, rerolls: number): AugmentChoice {
    let best = NO_CHOICE, bestScore = Number.NEGATIVE_INFINITY;
    offered.forEach((augment, choice) => {
        const score = greedyScoreOf(list[augment], loadout);
        if (score <= bestScore) return;
        best = choice;
        bestScore = score;
    });
    if (bestScore < REROLL_BELOW_SCORE && rerolls > 0) return {action: AugmentAction.Reroll, choice: NO_CHOICE};
    if (bestScore < SKIP_BELOW_SCORE) return {action: AugmentAction.Skip, choice: NO_CHOICE};
    return {action: AugmentAction.Pick, choice: best};
}

function alwaysChoice(offered: readonly number[], list: readonly AugmentConfig[], name: string, rerolls: number): AugmentChoice {
    const choice = offered.findIndex(augment => list[augment].name === name);
    if (choice !== NOT_FOUND) return {action: AugmentAction.Pick, choice};
    return {action: rerolls > 0 ? AugmentAction.Reroll : AugmentAction.Skip, choice: NO_CHOICE};
}

export function chooseAugment(policy: AugmentPolicy, offered: readonly number[], list: readonly AugmentConfig[], loadout: ShipLoadout, rerolls: number, random: BotRandom): AugmentChoice {
    switch (policy.kind) {
        case AugmentPolicyKind.Random:
            return {action: AugmentAction.Pick, choice: random.indexBelow(offered.length)};
        case AugmentPolicyKind.Greedy:
            return greedyChoice(offered, list, loadout, rerolls);
        case AugmentPolicyKind.Always:
            return alwaysChoice(offered, list, policy.augment, rerolls);
        case AugmentPolicyKind.Skip:
            return {action: AugmentAction.Skip, choice: NO_CHOICE};
    }
}

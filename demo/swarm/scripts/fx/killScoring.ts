import type {Entity, World} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import type {ComboConfig} from "../../generated/resources";
import {presentsEffects} from "../session";
import {killPointsOf} from "../flow/runOptions";
import {presentComboTier, presentKillPopup} from "./popups";
import {startHitStop} from "./impactFeel";

const FIRST_MULTIPLIER = 1;
const NO_COMBO = 0;
const NO_RADIUS = 0;

export const KillCause = {
    Shot: "shot",
    Bomb: "bomb",
} as const;

export type KillCause = typeof KillCause[keyof typeof KillCause];

export function comboMultiplierOf(combo: number, config: ComboConfig): number {
    let multiplier = FIRST_MULTIPLIER;
    for (const kills of config.tierKills) if (combo >= kills) multiplier++;
    return Math.min(multiplier, config.maxMultiplier);
}

export function breakCombo(state: SwarmState): void {
    state.combo = NO_COMBO;
    state.comboRemainingMs = 0;
}

export function isBigKill(world: World, entity: Entity, enemy: Enemy): boolean {
    const radius = world.entityManager.getComponent<SphereCollider>(entity, SphereCollider)?.radiusUnits ?? NO_RADIUS;
    return enemy.armour > 0 || radius >= world.resources.get(SwarmConfig).feel.hitStop.bossMinRadiusUnits;
}

export function scoreKill(world: World, state: SwarmState, entity: Entity, enemy: Enemy, cause: KillCause): number {
    const feel = world.resources.get(SwarmConfig).feel;
    const multiplierBefore = comboMultiplierOf(state.combo, feel.combo);
    state.combo++;
    state.comboRemainingMs = feel.combo.windowMs;
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    const multiplier = comboMultiplierOf(state.combo, feel.combo);
    const points = killPointsOf(world, enemy.points, multiplier);
    state.score += points;
    state.kills++;
    if (!presentsEffects(world)) return points;
    if (multiplier > multiplierBefore) presentComboTier(world, state.combo, multiplier);
    const position = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition);
    if (cause === KillCause.Shot && position !== undefined) presentKillPopup(world, enemy, multiplier, position.x, position.y);
    if (isBigKill(world, entity, enemy)) startHitStop(state, feel.hitStop.bigKillMs);
    return points;
}

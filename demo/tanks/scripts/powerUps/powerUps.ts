import type {PowerUpKind, TanksConfig} from "../../generated/resources";
import {hasPowerUpAt} from "../components";
import type {Tank} from "../components";
import {TANKS_CONFIG_FILE} from "../session";

const UNCHANGED_MULTIPLIER = 1;
const NO_EXTRA = 0;

export function powerUpKindAt(config: TanksConfig, kind: number): PowerUpKind {
    const found = config.powerUps.kinds[kind];
    if (found === undefined) throw new Error(`TanksConfig.powerUps.kinds has no entry ${kind}: add one in ${TANKS_CONFIG_FILE}`);
    return found;
}

export function activePowerUpOf(config: TanksConfig, tank: Readonly<Tank>, tick: number): PowerUpKind | undefined {
    return hasPowerUpAt(tank, tick) ? powerUpKindAt(config, tank.powerUp) : undefined;
}

export function isShieldedAt(config: TanksConfig, tank: Readonly<Tank>, tick: number): boolean {
    return activePowerUpOf(config, tank, tick)?.shield === true;
}

export function fireCooldownMultiplierOf(powerUpOrNone: PowerUpKind | undefined): number {
    return powerUpOrNone?.fireCooldownMultiplier ?? UNCHANGED_MULTIPLIER;
}

export function moveSpeedMultiplierOf(powerUpOrNone: PowerUpKind | undefined): number {
    return powerUpOrNone?.moveSpeedMultiplier ?? UNCHANGED_MULTIPLIER;
}

export function extraWallBouncesOf(powerUpOrNone: PowerUpKind | undefined): number {
    return powerUpOrNone?.extraWallBounces ?? NO_EXTRA;
}

export function spreadShellsOf(powerUpOrNone: PowerUpKind | undefined): number {
    return powerUpOrNone?.spreadShells ?? NO_EXTRA;
}

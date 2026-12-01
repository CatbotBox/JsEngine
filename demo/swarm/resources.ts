import {Resource} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {UNSCALED} from "./config";

export const SwarmPhase = {
    Title: "title",
    Starting: "starting",
    Playing: "playing",
    Choosing: "choosing",
    GameOver: "gameOver",
} as const;

export type SwarmPhase = typeof SwarmPhase[keyof typeof SwarmPhase];

export class SwarmState extends Resource {
    public phase: SwarmPhase = SwarmPhase.Title;
    public score: Int = 0;
    public kills: Int = 0;
    public wave: Int = 0;
    public lives: Int = 0;
    public bombs: Int = 0;
    public invulnerableRemainingMs = 0;
    public fireCooldownMs = 0;
    public magazineShots = 0;
    public intermissionRemainingMs = 0;
    public waveEnemyTarget: Int = 0;
    public waveEnemiesSpawned: Int = 0;
    public spawnBudget = 0;
    public lastClearEarnedBomb = false;
    public augmentChoices: Int[] = [];
    public augmentPicks: Int[] = [];
    public shipX = 0;
    public shipY = 0;
}

export class ShipLoadout extends Resource {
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

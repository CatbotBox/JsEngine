import {Resource} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {Int, PrefabAsset, TextLines} from "@jsengine/engine/scene";

export const MS_PER_SECOND = 1000;
export const SWARM_CONFIG_FILE = "assets/swarm.config.asset.json";
export const UNSCALED = 1;

const UNCAPPED = Number.POSITIVE_INFINITY;
const NO_SHARE = 0;

export class WaveCurve {
    public base = 0;
    public perWave = 0;
    public perWaveSquared = 0;
    public max = UNCAPPED;

    public valueAt(wavesAfterFirst: number): number {
        return Math.min(this.max, this.base + this.perWave * wavesAfterFirst + this.perWaveSquared * wavesAfterFirst * wavesAfterFirst);
    }
}

export class ShipConfig {
    public startLives: Int = 0;
    public startInvulnerabilityMs = 0;
    public speedUnitsPerSecond = 0;
    public radiusUnits = 0;
    public invulnerabilityMs = 0;
    public blinkIntervalMs = 0;
}

export class MagazineConfig {
    public capacity: Int = 0;
    public refillShotsPerSecond = 0;
    public loadedFireRateMultiplier = UNSCALED;
    public emptyFireRateMultiplier = UNSCALED;
}

export class WeaponConfig {
    public bullet: PrefabAsset | undefined = undefined;
    public heavyBullet: PrefabAsset | undefined = undefined;
    public heavyBulletExtraDamage: Int = 0;
    public needleBullet: PrefabAsset | undefined = undefined;
    public needleDamageLossPerHit: Int = 0;
    public minBulletDamage: Int = 0;
    public fireRateShotsPerSecond = 0;
    public bulletSpeedUnitsPerSecond = 0;
    public bulletsPerShot: Int = 0;
    public fanSpacingDegrees = 0;
    public aimJitterDegrees = 0;
    public rearShots: Int = 0;
    public ricochetBounces: Int = 0;
    public homingTurnDegreesPerSecond = 0;
    public homingSearchRadiusUnits = 0;
    public explosionRadiusUnits = 0;
    public explosionDamage: Int = 0;
    public needleStacks: Int = 0;
    public magazine = new MagazineConfig();
}

export class BombConfig {
    public startBombs: Int = 0;
    public radiusUnits = 0;
    public earnedEveryWaves: Int = 0;
    public maxBombs: Int = 0;
}

export class BombEffectVariant {
    public radiusUnits = 0;
    public prefab: PrefabAsset | undefined = undefined;
}

export class EffectsConfig {
    public shipHit: PrefabAsset | undefined = undefined;
    public shipDestroyed: PrefabAsset | undefined = undefined;
    public bomb: BombEffectVariant[] = [];
    public augmentPicked: PrefabAsset | undefined = undefined;
    public magazineFull: PrefabAsset | undefined = undefined;
    public rearMuzzle: PrefabAsset | undefined = undefined;
    public rearMuzzleOffsetUnits = 0;
    public explosion: PrefabAsset | undefined = undefined;
    public enemyPop: PrefabAsset | undefined = undefined;
}

export class AugmentConfig {
    public name = "";
    public tag = "";
    public upside = "";
    public downside = "";
    public fireRateMultiplier = UNSCALED;
    public bulletsPerShotAdded: Int = 0;
    public fanSpacingMultiplier = UNSCALED;
    public bulletDamageAdded: Int = 0;
    public bulletSpeedMultiplier = UNSCALED;
    public bulletLifetimeMultiplier = UNSCALED;
    public aimJitterDegreesAdded = 0;
    public rearShotsAdded: Int = 0;
    public magazineCapacityAdded: Int = 0;
    public ricochetBouncesAdded: Int = 0;
    public homingTurnDegreesPerSecondAdded = 0;
    public explosionRadiusAdded = 0;
    public needleStacksAdded: Int = 0;
    public moveSpeedMultiplier = UNSCALED;
    public enemySpeedMultiplier = UNSCALED;
    public bombRadiusMultiplier = UNSCALED;
    public maxBombsAdded: Int = 0;
    public bombEarnedEveryWavesAdded: Int = 0;
    public maxLivesAdded: Int = 0;
    public livesAdded: Int = 0;
}

export class AugmentsConfig {
    public everyWaves: Int = 0;
    public choices: Int = 0;
    public list: AugmentConfig[] = [];
}

export class EnemySpawn {
    public prefab: PrefabAsset | undefined = undefined;
    public name = "";
    public incoming = "";
    public firstWave: Int = 0;
    public spawnShare = new WaveCurve();

    public shareAt(wave: number): number {
        return wave < this.firstWave ? NO_SHARE : this.spawnShare.valueAt(wave - this.firstWave);
    }
}

export class WaveConfig {
    public firstWave: Int = 0;
    public intermissionMs = 0;
    public maxSpawnsPerFrame: Int = 0;
    public spawnMarginUnits = 0;
    public enemyCount = new WaveCurve();
    public spawnDurationMs = new WaveCurve();
    public enemySpeedMultiplier = new WaveCurve();
    public enemySpeedJitterFraction = 0;
    public maxEnemySteerRad = 0;
    public seekStopDistanceUnits = 0;
    public enemies: EnemySpawn[] = [];
}

export class ArenaConfig {
    public fallbackWidthUnits = 0;
    public fallbackHeightUnits = 0;
    public broadphaseMarginUnits = 0;
    public broadphaseCellSizeUnits = 0;
}

export class ControlHint {
    public keys = "";
    public effect = "";
}

export class TitleBanner {
    public lines: TextLines = [];
    public controls: ControlHint[] = [];
    public controlKeyColumns: Int = 0;
    public promptLines: TextLines = [];
    public color: TextColor = TextColor.DEFAULT;
}

export class WaveBanner {
    public lines: TextLines = [];
    public bombEarnedLines: TextLines = [];
    public newEnemyLines: TextLines = [];
    public color: TextColor = TextColor.DEFAULT;
}

export class AugmentChoiceBanner {
    public lines: TextLines = [];
    public choiceLines: TextLines = [];
    public promptLines: TextLines = [];
    public color: TextColor = TextColor.DEFAULT;
}

export class GameOverBanner {
    public lines: TextLines = [];
    public augmentLines: TextLines = [];
    public noAugmentLines: TextLines = [];
    public augmentFormat = "";
    public augmentSeparator = "";
    public augmentsPerLine: Int = 0;
    public promptLines: TextLines = [];
    public color: TextColor = TextColor.DEFAULT;
}

export class LastLifeWarning {
    public format = "";
    public blinkIntervalMs = 0;
    public color: TextColor = TextColor.DEFAULT;
}

export class SwarmHudConfig {
    public statusFormat = "";
    public statusColor: TextColor = TextColor.DEFAULT;
    public comboFormat = "";
    public magazineFormat = "";
    public lastLife = new LastLifeWarning();
    public augmentTagFormat = "";
    public augmentTagSeparator = "";
    public statsFormat = "";
    public statsRefreshMs = 0;
    public fpsAverageFrames: Int = 0;
    public panelPaddingColumns: Int = 0;
    public title = new TitleBanner();
    public wave = new WaveBanner();
    public augmentChoice = new AugmentChoiceBanner();
    public gameOver = new GameOverBanner();
}

export class ComboConfig {
    public windowMs = 0;
    public tierKills: Int[] = [];
    public maxMultiplier: Int = 0;
}

export class HitStopConfig {
    public timeScale = UNSCALED;
    public lifeLostMs = 0;
    public bigKillMs = 0;
    public bombMs = 0;
    public bossMinRadiusUnits = 0;
}

export class ShakeKick {
    public amplitudeUnits = 0;
    public durationMs = 0;
}

export class ShakeConfig {
    public lifeLost = new ShakeKick();
    public bomb = new ShakeKick();
    public gameOver = new ShakeKick();
}

export class PopupConfig {
    public prefab: PrefabAsset | undefined = undefined;
    public maxLive: Int = 0;
    public minKillPoints: Int = 0;
    public comboOffsetYUnits = 0;
    public bombOffsetYUnits = 0;
    public killFormat = "";
    public bombFormat = "";
    public comboFormat = "";
    public killColor: TextColor = TextColor.DEFAULT;
    public bombColor: TextColor = TextColor.DEFAULT;
    public comboColor: TextColor = TextColor.DEFAULT;
}

export class DeathPopPoolConfig {
    public prefab: PrefabAsset | undefined = undefined;
    public size: Int = 0;
}

export class FeelConfig {
    public combo = new ComboConfig();
    public hitFlashMs = 0;
    public hitStop = new HitStopConfig();
    public shake = new ShakeConfig();
    public popups = new PopupConfig();
    public deathPops = new DeathPopPoolConfig();
}

export class SwarmConfig extends Resource {
    public randomSeed: Int | undefined = undefined;
    public maxSimulationStepMs = 0;
    public arena = new ArenaConfig();
    public ship = new ShipConfig();
    public weapon = new WeaponConfig();
    public bomb = new BombConfig();
    public effects = new EffectsConfig();
    public augments = new AugmentsConfig();
    public waves = new WaveConfig();
    public feel = new FeelConfig();
    public hud = new SwarmHudConfig();
}

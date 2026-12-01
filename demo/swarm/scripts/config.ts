import type {AudioClip} from "@jsengine/engine/audio";
import {Resource} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {Int, PrefabAsset, Rgb, TextLines} from "@jsengine/engine/scene";
import {UI_GLYPH_SOURCES} from "@jsengine/engine/ui";
import type {UiGlyphSourceKind} from "@jsengine/engine/ui";

export const MS_PER_SECOND = 1000;
export const SWARM_CONFIG_FILE = "assets/config.asset.json";

const UNCAPPED = Number.POSITIVE_INFINITY;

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
    public invulnerabilityMs = 0;
    public blinkIntervalMs = 0;
}

export class WeaponConfig {
    public bullet: PrefabAsset | undefined = undefined;
    public fireRateShotsPerSecond = 0;
    public bulletSpeedUnitsPerSecond = 0;
}

export class BombConfig {
    public startBombs: Int = 0;
    public radiusUnits = 0;
    public shockwave: PrefabAsset | undefined = undefined;
    public earnedEveryWaves: Int = 0;
    public maxBombs: Int = 0;
}

export class SparkConfig {
    public prefab: PrefabAsset | undefined = undefined;
    public minLifetimeMs = 0;
    public maxLifetimeMs = 0;
    public minReachFraction = 0;
    public maxReachFraction = 0;
    public tints: Rgb[] = [];
    public lifeLostCount: Int = 0;
    public lifeLostReachUnits = 0;
    public shipDestroyedCount: Int = 0;
    public shipDestroyedReachUnits = 0;
}

export class ExplosionConfig {
    public prefab: PrefabAsset | undefined = undefined;
}

export class EnemySpawn {
    public prefab: PrefabAsset | undefined = undefined;
    public spawnShare = new WaveCurve();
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
    public fallbackScreenColumns = 0;
    public fallbackScreenRows = 0;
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
    public color: TextColor = TextColor.DEFAULT;
}

export class GameOverBanner {
    public lines: TextLines = [];
    public color: TextColor = TextColor.DEFAULT;
}

export class SwarmHudConfig {
    public statusFormat = "";
    public statsFormat = "";
    public statsRefreshMs = 0;
    public fpsAverageFrames: Int = 0;
    public title = new TitleBanner();
    public wave = new WaveBanner();
    public gameOver = new GameOverBanner();
}

export class SettingsMenuConfig {
    public settingsPrefab: PrefabAsset | undefined = undefined;
    public resetConfirmPrefab: PrefabAsset | undefined = undefined;
}

export class SoundConfig {
    public shoot: AudioClip | undefined = undefined;
    public hit: AudioClip | undefined = undefined;
    public bomb: AudioClip | undefined = undefined;
    public waveStart: AudioClip | undefined = undefined;
    public gameOver: AudioClip | undefined = undefined;
}

export class RumbleConfig {
    public durationMs = 0;
    public strongMagnitude = 0;
    public weakMagnitude = 0;
}

export class ShipSpawnPoint {
    public xUnits = 0;
    public yUnits = 0;
}

export class CoopConfig {
    public ship: PrefabAsset | undefined = undefined;
    public scoreboard: PrefabAsset | undefined = undefined;
    public spawnPoints: ShipSpawnPoint[] = [];
    public arenaWidthUnits = 0;
    public arenaHeightUnits = 0;
}

export class SwarmConfig extends Resource {
    public pilotName = "";
    public uiScale = 1;
    public glyphSource: UiGlyphSourceKind = UI_GLYPH_SOURCES.host;
    public randomSeed: Int | undefined = undefined;
    public maxSimulationStepMs = 0;
    public arena = new ArenaConfig();
    public ship = new ShipConfig();
    public weapon = new WeaponConfig();
    public bomb = new BombConfig();
    public sparks = new SparkConfig();
    public explosion = new ExplosionConfig();
    public waves = new WaveConfig();
    public hud = new SwarmHudConfig();
    public menu = new SettingsMenuConfig();
    public sounds = new SoundConfig();
    public bombRumble = new RumbleConfig();
    public shipHitRumble = new RumbleConfig();
    public coop = new CoopConfig();
}

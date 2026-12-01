import {System} from "@jsengine/engine/core";
import type {EntityCommandBuffer} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner} from "@jsengine/engine/scene";
import {Enemy, Scatter, SteersItself} from "./components";
import {desyncEnemy} from "./enemies";
import {SEEK_PRIORITY, WAVE_PRIORITY} from "./frameOrder";
import {offerAugments} from "./augments";
import {ShipLoadout, SwarmPhase, SwarmState} from "./resources";
import {
    commandBufferOf,
    ENEMY_PREFAB_FIELD,
    fullExtentOf,
    POSITION_STRIDE,
    POSITION_X,
    POSITION_Y,
    randomOf,
    requirePrefab,
    simulationStepMs,
    SwarmArena,
    WIDTH_UNITS_PER_SCREEN_UNIT_Y,
} from "./simulation";
import {MS_PER_SECOND, SWARM_CONFIG_FILE, SwarmConfig, UNSCALED} from "./config";
import type {EnemySpawn, WaveConfig} from "./config";

function enemySpawnFor(enemies: readonly EnemySpawn[], wave: number, roll: number): EnemySpawn {
    if (enemies.length === 0) throw new Error(`SwarmConfig.waves.enemies is empty: list at least one enemy prefab in ${SWARM_CONFIG_FILE}`);
    let cumulativeShare = 0;
    for (const enemy of enemies) {
        cumulativeShare += enemy.shareAt(wave);
        if (roll < cumulativeShare) return enemy;
    }
    return enemies[enemies.length - 1];
}

export class WaveSystem extends System {
    private _enemies = this.createEntityQuery([Enemy]);

    override priority(): number {
        return WAVE_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.world.resources.getOrCreate(ShipLoadout);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        const config = this.world.resources.get(SwarmConfig);
        const waves = config.waves;
        const stepMs = simulationStepMs(this.world);
        if (state.intermissionRemainingMs > 0) {
            state.intermissionRemainingMs -= stepMs;
            if (state.intermissionRemainingMs > 0) return;
            this.beginWave(state, waves);
        }
        if (state.waveEnemiesSpawned >= state.waveEnemyTarget) {
            if (this._enemies.enabledEntityCount() === 0) this.clearWave(state, config);
            return;
        }
        state.spawnBudget += stepMs * state.waveEnemyTarget / waves.spawnDurationMs.valueAt(state.wave - waves.firstWave);
        const spawns = Math.min(Math.floor(state.spawnBudget), state.waveEnemyTarget - state.waveEnemiesSpawned, waves.maxSpawnsPerFrame);
        const buffer = commandBufferOf(this.world);
        for (let i = 0; i < spawns; i++) this.spawnEnemy(state, waves, buffer);
        state.spawnBudget -= spawns;
        state.waveEnemiesSpawned += spawns;
    }

    private beginWave(state: SwarmState, waves: WaveConfig): void {
        state.intermissionRemainingMs = 0;
        state.waveEnemyTarget = waves.enemyCount.valueAt(state.wave - waves.firstWave);
        state.waveEnemiesSpawned = 0;
        state.spawnBudget = 0;
    }

    private clearWave(state: SwarmState, config: SwarmConfig): void {
        const clearedWave = state.wave;
        const loadout = this.world.resources.get(ShipLoadout);
        const earnedBomb = clearedWave % loadout.bombEarnedEveryWaves === 0 && state.bombs < loadout.maxBombs;
        if (earnedBomb) state.bombs++;
        state.lastClearEarnedBomb = earnedBomb;
        state.wave = clearedWave + 1;
        state.intermissionRemainingMs = config.waves.intermissionMs;
        state.waveEnemyTarget = 0;
        state.waveEnemiesSpawned = 0;
        state.spawnBudget = 0;
        if (clearedWave % config.augments.everyWaves === 0) offerAugments(this.world, state);
    }

    private spawnEnemy(state: SwarmState, waves: WaveConfig, buffer: EntityCommandBuffer): void {
        const random = randomOf(this.world), arena = this.world.resources.get(SwarmArena);
        const wavesAfterFirst = state.wave - waves.firstWave;
        const kind = enemySpawnFor(waves.enemies, state.wave, random.next());
        const halfWidth = arena.halfWidthUnits + waves.spawnMarginUnits;
        const halfHeight = arena.halfHeightUnits * WIDTH_UNITS_PER_SCREEN_UNIT_Y + waves.spawnMarginUnits;
        const width = fullExtentOf(halfWidth), height = fullExtentOf(halfHeight);
        const topEnd = width, rightEnd = topEnd + height, bottomEnd = rightEnd + width;
        const along = random.next() * (bottomEnd + height);
        let x: number, y: number;
        if (along < topEnd) {
            x = along - halfWidth;
            y = -halfHeight;
        } else if (along < rightEnd) {
            x = halfWidth;
            y = along - topEnd - halfHeight;
        } else if (along < bottomEnd) {
            x = halfWidth - (along - rightEnd);
            y = halfHeight;
        } else {
            x = -halfWidth;
            y = halfHeight - (along - bottomEnd);
        }
        const speedMultiplier = waves.enemySpeedMultiplier.valueAt(wavesAfterFirst) * this.world.resources.get(ShipLoadout).enemySpeedMultiplier;
        const jitter = random.between(UNSCALED - waves.enemySpeedJitterFraction, UNSCALED + waves.enemySpeedJitterFraction);
        const steer = random.between(-waves.maxEnemySteerRad, waves.maxEnemySteerRad);
        const template = this.world.resources.get(PrefabSpawner).templateOf(requirePrefab(kind.prefab, ENEMY_PREFAB_FIELD));
        const spawned = template.spawn(buffer);
        desyncEnemy(spawned, template, random);
        const enemy = spawned.rootComponent(Enemy);
        enemy.speedUnitsPerSecond = enemy.speedUnitsPerSecond * speedMultiplier * jitter;
        enemy.steerCos = Math.cos(steer);
        enemy.steerSin = Math.sin(steer);
        const position = spawned.rootComponent(LocalPosition);
        position.x = x;
        position.y = y / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
    }
}

export class EnemySeekSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, LocalPosition], [SteersItself, Scatter]);

    override priority(): number {
        return SEEK_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._enemies);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        const stopDistance = this.world.resources.get(SwarmConfig).waves.seekStopDistanceUnits;
        const stepSeconds = simulationStepMs(this.world) / MS_PER_SECOND;
        const targetX = state.shipX, targetY = state.shipY * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
        this._enemies.stream({read: {enemy: Enemy}, write: {position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const enemy = enemies.get(i) as Enemy;
                const p = i * POSITION_STRIDE;
                const dx = targetX - positions[p + POSITION_X];
                const dy = targetY - positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                if (distance <= stopDistance) continue;
                const scale = Math.min(enemy.speedUnitsPerSecond * stepSeconds, distance) / distance;
                const stepX = dx * scale, stepY = dy * scale;
                positions[p + POSITION_X] += stepX * enemy.steerCos - stepY * enemy.steerSin;
                positions[p + POSITION_Y] += (stepX * enemy.steerSin + stepY * enemy.steerCos) / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
            }
        });
    }
}

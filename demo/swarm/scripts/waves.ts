import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {MS_PER_SECOND, seededRandomOf} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Enemy, Ship} from "./components";
import {fullExtentOf, SwarmArena} from "./arena";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import type {EnemySpawn, WaveConfig} from "../generated/config";
import {presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "./session";
import {playWaveStartSound} from "./sounds";
import {SceneShipRemovalSystem} from "./players";
import {waveCurveValueAt} from "./waveCurves";
import {offerAugments, shipLoadoutOf} from "./augments";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const ENEMY_PREFAB_FIELD = "SwarmConfig.waves.enemies[].prefab";

const UNSCALED = 1;
const SHIP_COORDINATES = 2;
const SHIP_X = 0;
const SHIP_Y = 1;
const INITIAL_SHIP_CAPACITY = 4;
const CAPACITY_GROWTH_FACTOR = 2;
const NO_SHIP = -1;
const NO_AUGMENT_WAVES = 0;
const SHIP_ROWS = {read: {ship: Ship}};

function enemySpawnFor(enemies: readonly EnemySpawn[], wavesAfterFirst: number, roll: number): EnemySpawn {
    if (enemies.length === 0) throw new Error(`SwarmConfig.waves.enemies is empty: list at least one enemy prefab in ${SWARM_CONFIG_FILE}`);
    let cumulativeShare = 0;
    for (const enemy of enemies) {
        cumulativeShare += waveCurveValueAt(enemy.spawnShare, wavesAfterFirst);
        if (roll < cumulativeShare) return enemy;
    }
    return enemies[enemies.length - 1];
}

export class WaveSystem extends System {
    private _enemies = this.createEntityQuery([Enemy]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SceneShipRemovalSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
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
        state.spawnBudget += stepMs * state.waveEnemyTarget / waveCurveValueAt(waves.spawnDurationMs, state.wave - waves.firstWave);
        const spawns = Math.min(Math.floor(state.spawnBudget), state.waveEnemyTarget - state.waveEnemiesSpawned, waves.maxSpawnsPerFrame);
        const buffer = commandBufferOf(this.world);
        for (let i = 0; i < spawns; i++) this.spawnEnemy(state, waves, buffer);
        state.spawnBudget -= spawns;
        state.waveEnemiesSpawned += spawns;
    }

    private beginWave(state: SwarmState, waves: WaveConfig): void {
        state.intermissionRemainingMs = 0;
        state.waveEnemyTarget = waveCurveValueAt(waves.enemyCount, state.wave - waves.firstWave);
        state.waveEnemiesSpawned = 0;
        state.spawnBudget = 0;
        if (presentsEffects(this.world)) playWaveStartSound(this.world);
    }

    private clearWave(state: SwarmState, config: SwarmConfig): void {
        const clearedWave = state.wave;
        const loadout = shipLoadoutOf(this.world);
        const earnedBomb = clearedWave % loadout.bombEarnedEveryWaves === 0 && state.bombs < loadout.maxBombs;
        if (earnedBomb) state.bombs++;
        state.lastClearEarnedBomb = earnedBomb;
        state.wave = clearedWave + 1;
        state.intermissionRemainingMs = config.waves.intermissionMs;
        state.waveEnemyTarget = 0;
        state.waveEnemiesSpawned = 0;
        state.spawnBudget = 0;
        const everyWaves = config.augments.everyWaves;
        if (everyWaves > NO_AUGMENT_WAVES && clearedWave % everyWaves === 0) offerAugments(this.world, state);
    }

    private spawnEnemy(state: SwarmState, waves: WaveConfig, buffer: EntityCommandBuffer): void {
        const random = seededRandomOf(this.world, this.world.resources.get(SwarmConfig).randomSeed), arena = this.world.resources.get(SwarmArena);
        const wavesAfterFirst = state.wave - waves.firstWave;
        const kind = enemySpawnFor(waves.enemies, wavesAfterFirst, random.next());
        const halfWidth = arena.halfWidthUnits + waves.spawnMarginUnits;
        const halfHeight = arena.halfHeightUnits + waves.spawnMarginUnits;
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
        const speedMultiplier = waveCurveValueAt(waves.enemySpeedMultiplier, wavesAfterFirst) * shipLoadoutOf(this.world).enemySpeedMultiplier;
        const jitter = random.between(UNSCALED - waves.enemySpeedJitterFraction, UNSCALED + waves.enemySpeedJitterFraction);
        const steer = random.between(-waves.maxEnemySteerRad, waves.maxEnemySteerRad);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(buffer, requirePrefab(kind.prefab, ENEMY_PREFAB_FIELD, SWARM_CONFIG_FILE));
        const enemy = spawned.rootComponent(Enemy);
        enemy.speedUnitsPerSecond = enemy.speedUnitsPerSecond * speedMultiplier * jitter;
        enemy.steerCos = Math.cos(steer);
        enemy.steerSin = Math.sin(steer);
        const position = spawned.rootComponent(LocalPosition);
        position.x = x;
        position.y = y;
    }
}

export class EnemySeekSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, LocalPosition]);
    private _ships = this.createEntityQuery([Ship]);
    private _shipPositions = new Float64Array(INITIAL_SHIP_CAPACITY * SHIP_COORDINATES);
    private _shipCount = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SceneShipRemovalSystem, WaveSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._enemies);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        this._shipCount = 0;
        this._ships.stream(SHIP_ROWS).consume(({ship}) => this.addShip(ship.xUnits, ship.yUnits));
        if (this._shipCount === 0) return;
        const stopDistance = this.world.resources.get(SwarmConfig).waves.seekStopDistanceUnits;
        const stepSeconds = simulationStepMs(this.world) / MS_PER_SECOND;
        const ships = this._shipPositions;
        this._enemies.stream({read: {enemy: Enemy}, write: {position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const enemy = enemies.get(i) as Enemy;
                const p = i * POSITION_STRIDE;
                const target = this.nearestShipTo(positions[p + POSITION_X], positions[p + POSITION_Y]) * SHIP_COORDINATES;
                const dx = ships[target + SHIP_X] - positions[p + POSITION_X];
                const dy = ships[target + SHIP_Y] - positions[p + POSITION_Y];
                const distance = Math.sqrt(dx * dx + dy * dy);
                if (distance <= stopDistance) continue;
                const scale = Math.min(enemy.speedUnitsPerSecond * stepSeconds, distance) / distance;
                const stepX = dx * scale, stepY = dy * scale;
                positions[p + POSITION_X] += stepX * enemy.steerCos - stepY * enemy.steerSin;
                positions[p + POSITION_Y] += stepX * enemy.steerSin + stepY * enemy.steerCos;
            }
        });
    }

    private addShip(x: number, y: number): void {
        const index = this._shipCount * SHIP_COORDINATES;
        if (index + SHIP_COORDINATES > this._shipPositions.length) {
            const grown = new Float64Array(this._shipPositions.length * CAPACITY_GROWTH_FACTOR);
            grown.set(this._shipPositions);
            this._shipPositions = grown;
        }
        this._shipPositions[index + SHIP_X] = x;
        this._shipPositions[index + SHIP_Y] = y;
        this._shipCount++;
    }

    private nearestShipTo(x: number, y: number): number {
        const ships = this._shipPositions;
        let nearest = NO_SHIP, nearestSquared = Number.POSITIVE_INFINITY;
        for (let s = 0; s < this._shipCount; s++) {
            const dx = ships[s * SHIP_COORDINATES + SHIP_X] - x, dy = ships[s * SHIP_COORDINATES + SHIP_Y] - y;
            const squared = dx * dx + dy * dy;
            if (squared >= nearestSquared) continue;
            nearest = s;
            nearestSquared = squared;
        }
        return nearest;
    }
}

import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {MS_PER_SECOND, seededRandomOf} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Boss, Enemy, Scatter, Ship, SteersItself} from "./components";
import {fullExtentOf, scaledEnemyCount, SwarmArena} from "./arena";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import type {EnemySpawn, WaveConfig} from "../generated/config";
import {presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "./session";
import {SceneShipRemovalSystem} from "./players";
import {enemyShareAt, waveCurveValueAt} from "./waveCurves";
import {offerAugments, teamLoadoutOf} from "./augments";
import {ShipTargets, ShipTargetsSystem} from "./shipTargets";
import {desyncEnemy} from "./enemies";
import {isBossWave, maxEnemiesAliveOf, playWaveStartSoundFor, spawnBoss} from "./bosses";
import {difficultyOf, scaledHitPoints} from "./runOptions";
import {playerCountFrom, waveEnemyCountScaleOf} from "./teamScaling";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const ENEMY_PREFAB_FIELD = "SwarmConfig.waves.enemies[].prefab";
const BOSS_ROWS = {read: {enemy: Enemy}};

const UNSCALED = 1;
const NO_AUGMENT_WAVES = 0;
const NO_ENEMIES = 0;
const NO_OFFERS = 0;
const ONE_OFFER = 1;

function enemySpawnFor(enemies: readonly EnemySpawn[], wave: number, roll: number): EnemySpawn {
    if (enemies.length === 0) throw new Error(`SwarmConfig.waves.enemies is empty: list at least one enemy prefab in ${SWARM_CONFIG_FILE}`);
    let cumulativeShare = 0;
    for (const enemy of enemies) {
        cumulativeShare += enemyShareAt(enemy, wave);
        if (roll < cumulativeShare) return enemy;
    }
    return enemies[enemies.length - 1];
}

export class WaveSystem extends System {
    private _enemies = this.createEntityQuery([Enemy]);
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private _ships = this.createEntityQuery([Ship]);
    private _liveBosses = 0;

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
        const bossWave = isBossWave(config.bosses, state.wave);
        if (state.intermissionRemainingMs > 0) {
            state.intermissionRemainingMs -= stepMs;
            if (state.intermissionRemainingMs > 0) return;
            this.beginWave(state, config);
            if (bossWave) return;
        }
        if (bossWave) {
            this.continueBossWave(state, config, stepMs);
            return;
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

    private beginWave(state: SwarmState, config: SwarmConfig): void {
        const waves = config.waves;
        state.intermissionRemainingMs = 0;
        state.waveEnemiesSpawned = 0;
        state.spawnBudget = 0;
        state.wavePlayers = playerCountFrom(this._ships.entityCountIncludingDisabled());
        if (isBossWave(config.bosses, state.wave)) {
            state.waveEnemyTarget = NO_ENEMIES;
            spawnBoss(this.world, commandBufferOf(this.world), state.wave);
        } else {
            const unscaled = waveCurveValueAt(waves.enemyCount, state.wave - waves.firstWave) * difficultyOf(this.world).enemyCountMultiplier * waveEnemyCountScaleOf(this.world);
            state.waveEnemyTarget = scaledEnemyCount(unscaled, this.world.resources.get(SwarmArena).enemyCountScale);
        }
        if (presentsEffects(this.world)) playWaveStartSoundFor(this.world, state.wave);
    }

    private continueBossWave(state: SwarmState, config: SwarmConfig, stepMs: number): void {
        if (this.liveBossCount() > 0) {
            this.trickleEscorts(state, config, stepMs);
            return;
        }
        if (this._enemies.enabledEntityCount() === 0) this.clearWave(state, config);
    }

    private liveBossCount(): number {
        this._liveBosses = 0;
        this._bosses.stream(BOSS_ROWS).consume(({enemy}) => {
            if (enemy.hitPoints > 0) this._liveBosses++;
        });
        return this._liveBosses;
    }

    private trickleEscorts(state: SwarmState, config: SwarmConfig, stepMs: number): void {
        const waves = config.waves, bosses = config.bosses;
        const room = maxEnemiesAliveOf(this.world) - this._enemies.enabledEntityCount();
        if (room <= 0) return;
        const escortsPerSecond = waveCurveValueAt(bosses.escortsPerSecond, state.wave - waves.firstWave) * this.world.resources.get(SwarmArena).escortScale;
        state.spawnBudget += stepMs * escortsPerSecond / MS_PER_SECOND;
        const spawns = Math.min(Math.floor(state.spawnBudget), room, waves.maxSpawnsPerFrame);
        if (spawns <= 0) return;
        const buffer = commandBufferOf(this.world);
        for (let i = 0; i < spawns; i++) this.spawnEnemy(state, waves, buffer);
        state.spawnBudget -= spawns;
        state.waveEnemiesSpawned += spawns;
    }

    private clearWave(state: SwarmState, config: SwarmConfig): void {
        const clearedWave = state.wave;
        const loadout = teamLoadoutOf(this.world);
        const earnedBomb = clearedWave % loadout.bombEarnedEveryWaves === 0 && state.bombs < loadout.maxBombs;
        if (earnedBomb) state.bombs++;
        state.lastClearEarnedBomb = earnedBomb;
        if (isBossWave(config.bosses, clearedWave)) state.rerolls += config.augments.rerollsPerBossKill;
        state.wave = clearedWave + 1;
        state.intermissionRemainingMs = config.waves.intermissionMs;
        state.waveEnemyTarget = 0;
        state.waveEnemiesSpawned = 0;
        state.spawnBudget = 0;
        const everyWaves = config.augments.everyWaves;
        const cadenceOffers = everyWaves > NO_AUGMENT_WAVES && clearedWave % everyWaves === 0 ? ONE_OFFER : NO_OFFERS;
        const bossOffers = isBossWave(config.bosses, clearedWave) ? config.bosses.bonusAugmentPicks : NO_OFFERS;
        const offers = cadenceOffers + bossOffers;
        if (offers <= NO_OFFERS) return;
        state.augmentOffersQueued = offers - ONE_OFFER;
        offerAugments(this.world, state);
    }

    private spawnEnemy(state: SwarmState, waves: WaveConfig, buffer: EntityCommandBuffer): void {
        const random = seededRandomOf(this.world, this.world.resources.get(SwarmConfig).randomSeed), arena = this.world.resources.get(SwarmArena);
        const wavesAfterFirst = state.wave - waves.firstWave;
        const kind = enemySpawnFor(waves.enemies, state.wave, random.next());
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
        const difficulty = difficultyOf(this.world);
        const speedMultiplier = waveCurveValueAt(waves.enemySpeedMultiplier, wavesAfterFirst) * teamLoadoutOf(this.world).enemySpeedMultiplier * difficulty.enemySpeedMultiplier;
        const jitter = random.between(UNSCALED - waves.enemySpeedJitterFraction, UNSCALED + waves.enemySpeedJitterFraction);
        const steer = random.between(-waves.maxEnemySteerRad, waves.maxEnemySteerRad);
        const template = this.world.resources.get(PrefabSpawner).templateOf(requirePrefab(kind.prefab, ENEMY_PREFAB_FIELD, SWARM_CONFIG_FILE));
        const spawned = template.spawn(buffer);
        desyncEnemy(spawned, template, random);
        const enemy = spawned.rootComponent(Enemy);
        enemy.hitPoints = scaledHitPoints(enemy.hitPoints, difficulty.enemyHitPointsMultiplier);
        enemy.speedUnitsPerSecond = enemy.speedUnitsPerSecond * speedMultiplier * jitter;
        enemy.steerCos = Math.cos(steer);
        enemy.steerSin = Math.sin(steer);
        const position = spawned.rootComponent(LocalPosition);
        position.x = x;
        position.y = y;
    }
}

export class EnemySeekSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, LocalPosition], [SteersItself, Scatter]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SceneShipRemovalSystem, ShipTargetsSystem, WaveSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._enemies);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        const targets = this.world.resources.getOrCreate(ShipTargets);
        if (targets.count === 0) return;
        const stopDistance = this.world.resources.get(SwarmConfig).waves.seekStopDistanceUnits;
        const stepSeconds = simulationStepMs(this.world) / MS_PER_SECOND;
        this._enemies.stream({read: {enemy: Enemy}, write: {position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const enemy = enemies.get(i) as Enemy;
                const p = i * POSITION_STRIDE;
                const target = targets.nearestTo(positions[p + POSITION_X], positions[p + POSITION_Y]);
                const dx = targets.xAt(target) - positions[p + POSITION_X];
                const dy = targets.yAt(target) - positions[p + POSITION_Y];
                const distance = Math.sqrt(dx * dx + dy * dy);
                if (distance <= stopDistance) continue;
                const scale = Math.min(enemy.speedUnitsPerSecond * stepSeconds, distance) / distance;
                const stepX = dx * scale, stepY = dy * scale;
                positions[p + POSITION_X] += stepX * enemy.steerCos - stepY * enemy.steerSin;
                positions[p + POSITION_Y] += stepX * enemy.steerSin + stepY * enemy.steerCos;
            }
        });
    }
}

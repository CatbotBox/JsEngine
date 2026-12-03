import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor, World} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Velocity} from "@jsengine/engine/motion";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "@jsengine/engine/scene";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {Boss, BossPhase, Enemy, HiveQueen, Juggernaut, JuggernautAction, TwinLancer} from "../components";
import {BossKind, SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {BossesConfig, BossStats, TwinLancersConfig} from "../../generated/config";
import {bossHitPointsScaleOf, scaledEnemyCount, SwarmArena} from "../arena/arena";
import {ShipTargets} from "../player/shipTargets";
import {teamLoadoutOf} from "../augments/augments";
import {SWARM_CONFIG_FILE} from "../session";
import {difficultyOf, scaledHitPoints} from "../flow/runOptions";
import {waveBossHitPointsScaleOf, waveEscortCapScaleOf} from "../waves/teamScaling";
import {playBossWarningSound, playWaveStartSound} from "../audio/sounds";
import {WaveSystem} from "../waves/waves";
import {HiveQueenSystem} from "./hiveQueen";
import {JuggernautSystem} from "./juggernaut";
import {TwinLancerSystem} from "./twinLancers";

export const TWIN_LANCER_BODIES = 2;
export const RAD_PER_DEGREE = Math.PI / 180;

const NO_BOSS_WAVES = 0;
const NO_WAVE = 0;
const FIRST_APPEARANCE = 1;
const SINGLE_BODY = 1;
const NO_RADIUS = 0;
const NO_HIT_POINTS = 0;
const ARENA_CENTRE = 0;
const LANCER_START_RAD = 0;
const PHASE_ROWS = {read: {boss: Boss, enemy: Enemy}};
const PROMOTE_ROWS = {write: {boss: Boss}};
const BOUNDS_ROWS = {read: {collider: SphereCollider}, write: {position: LocalPosition}};

export function isBossWave(bosses: BossesConfig, wave: number): boolean {
    return bosses.everyWaves > NO_BOSS_WAVES && wave > NO_WAVE && wave % bosses.everyWaves === 0;
}

function appearanceIndexAt(bosses: BossesConfig, wave: number): number {
    return wave / bosses.everyWaves - FIRST_APPEARANCE;
}

export function bossKindAt(bosses: BossesConfig, wave: number): BossKind {
    const order = bosses.order;
    if (order.length === 0) throw new Error(`SwarmConfig.bosses.order is empty: list the bosses to cycle through in ${SWARM_CONFIG_FILE}`);
    return order[appearanceIndexAt(bosses, wave) % order.length];
}

export function bossCycleAt(bosses: BossesConfig, wave: number): number {
    return Math.floor(appearanceIndexAt(bosses, wave) / bosses.order.length);
}

export function bossStatsOf(bosses: BossesConfig, kind: BossKind): BossStats {
    switch (kind) {
        case BossKind.HiveQueen:
            return bosses.hiveQueen.stats;
        case BossKind.Juggernaut:
            return bosses.juggernaut.stats;
        case BossKind.TwinLancers:
            return bosses.twinLancers.stats;
    }
}

export function bossHitPointsAt(stats: BossStats, cycle: number): number {
    return stats.hitPoints + stats.extraHitPointsPerAppearance * cycle;
}

export function bodiesOf(kind: BossKind): number {
    return kind === BossKind.TwinLancers ? TWIN_LANCER_BODIES : SINGLE_BODY;
}

export function bossOf(world: World, entity: Entity): Boss | undefined {
    return world.entityManager.getComponent<Boss>(entity, Boss);
}

export function bossesAct(world: World): boolean {
    return world.resources.get(SwarmState).phase === SwarmPhase.Playing && world.resources.getOrCreate(ShipTargets).count > 0;
}

export function playWaveStartSoundFor(world: World, wave: number): void {
    if (isBossWave(world.resources.get(SwarmConfig).bosses, wave)) playBossWarningSound(world);
    else playWaveStartSound(world);
}

export function arenaLimitOf(halfExtentUnits: number, radiusUnits: number): number {
    return Math.max(NO_RADIUS, halfExtentUnits - radiusUnits);
}

export function clampedTo(value: number, limit: number): number {
    return Math.min(limit, Math.max(-limit, value));
}

export function lancerOrbitRadiusUnits(arena: SwarmArena, lancers: TwinLancersConfig, bodyRadiusUnits: number): number {
    return Math.min(lancers.orbitRadiusUnits * arena.patternScale, arenaLimitOf(Math.min(arena.halfWidthUnits, arena.halfHeightUnits), bodyRadiusUnits));
}

export function maxEnemiesAliveOf(world: World): number {
    return scaledEnemyCount(world.resources.get(SwarmConfig).bosses.maxEnemiesAlive, world.resources.get(SwarmArena).escortScale * waveEscortCapScaleOf(world));
}

export function fireEnemyShot(buffer: EntityCommandBuffer, world: World, prefab: PrefabAsset, x: number, y: number, angleRad: number, speedUnitsPerSecond: number): void {
    const shot = world.resources.get(PrefabSpawner).spawn(buffer, prefab);
    const velocity = shot.rootComponent(Velocity);
    velocity.xUnitsPerSecond = Math.cos(angleRad) * speedUnitsPerSecond;
    velocity.yUnitsPerSecond = Math.sin(angleRad) * speedUnitsPerSecond;
    const position = shot.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
}

function prefabFieldOf(kind: BossKind): string {
    return `SwarmConfig.bosses.${kind}.stats.prefab`;
}

function placeAtTopEdge(position: LocalPosition, arena: SwarmArena, radiusUnits: number): void {
    position.x = ARENA_CENTRE;
    position.y = -arenaLimitOf(arena.halfHeightUnits, radiusUnits);
}

function prepareBody(world: World, spawned: SpawnedPrefab, kind: BossKind, body: number, bodies: number, radiusUnits: number): void {
    const bosses = world.resources.get(SwarmConfig).bosses, arena = world.resources.get(SwarmArena), position = spawned.rootComponent(LocalPosition);
    switch (kind) {
        case BossKind.HiveQueen: {
            const queen = spawned.rootComponent(HiveQueen);
            queen.broodCooldownMs = bosses.hiveQueen.broodIntervalMs;
            queen.ringCooldownMs = bosses.hiveQueen.ringIntervalMs * arena.patternTimeScale;
            placeAtTopEdge(position, arena, radiusUnits);
            return;
        }
        case BossKind.Juggernaut: {
            const juggernaut = spawned.rootComponent(Juggernaut);
            juggernaut.action = JuggernautAction.Advancing;
            juggernaut.actionRemainingMs = bosses.juggernaut.advanceMs * arena.patternTimeScale;
            placeAtTopEdge(position, arena, radiusUnits);
            return;
        }
        case BossKind.TwinLancers: {
            const lancers = bosses.twinLancers, lancer = spawned.rootComponent(TwinLancer), volleyIntervalMs = lancers.volleyIntervalMs * arena.patternTimeScale;
            lancer.orbitOffsetRad = body * FULL_TURN_RAD / bodies;
            lancer.orbitRad = LANCER_START_RAD;
            lancer.volleyCooldownMs = volleyIntervalMs + body * volleyIntervalMs / bodies;
            const orbit = lancerOrbitRadiusUnits(arena, lancers, radiusUnits);
            position.x = Math.cos(lancer.orbitRad + lancer.orbitOffsetRad) * orbit;
            position.y = Math.sin(lancer.orbitRad + lancer.orbitOffsetRad) * orbit;
            return;
        }
    }
}

export function spawnBoss(world: World, buffer: EntityCommandBuffer, wave: number): void {
    const bosses = world.resources.get(SwarmConfig).bosses;
    const kind = bossKindAt(bosses, wave), stats = bossStatsOf(bosses, kind), bodies = bodiesOf(kind);
    const template = world.resources.get(PrefabSpawner).templateOf(requirePrefab(stats.prefab, prefabFieldOf(kind), SWARM_CONFIG_FILE));
    const arena = world.resources.get(SwarmArena);
    const unscaledHitPoints = bossHitPointsAt(stats, bossCycleAt(bosses, wave)) * bossHitPointsScaleOf(arena, stats) * waveBossHitPointsScaleOf(world);
    const hitPoints = scaledHitPoints(unscaledHitPoints, difficultyOf(world).bossHitPointsMultiplier);
    const speed = stats.speedUnitsPerSecond * teamLoadoutOf(world).enemySpeedMultiplier * arena.patternScale;
    const radius = template.rootComponentDefaults(SphereCollider)?.radiusUnits ?? NO_RADIUS;
    for (let body = 0; body < bodies; body++) {
        const spawned = template.spawn(buffer);
        const enemy = spawned.rootComponent(Enemy);
        enemy.hitPoints = hitPoints;
        enemy.points = stats.points;
        enemy.armour = stats.armour;
        enemy.speedUnitsPerSecond = speed;
        enemy.woundedTint = stats.tint;
        const boss = spawned.rootComponent(Boss);
        boss.kind = kind;
        boss.maxHitPoints = hitPoints * bodies;
        spawned.rootComponent(Sprite).tint = stats.tint;
        prepareBody(world, spawned, kind, body, bodies, radius);
    }
}

export class BossPhaseSystem extends System {
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private readonly _hitPointsByKind = new Map<BossKind, number>();
    private _bossesConfig!: BossesConfig;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [WaveSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._bosses);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Playing) return;
        this._bossesConfig = this.world.resources.get(SwarmConfig).bosses;
        const hitPointsByKind = this._hitPointsByKind;
        hitPointsByKind.clear();
        this._bosses.stream(PHASE_ROWS).consume(({boss, enemy}) => {
            hitPointsByKind.set(boss.kind, (hitPointsByKind.get(boss.kind) ?? NO_HIT_POINTS) + Math.max(NO_HIT_POINTS, enemy.hitPoints));
        });
        this._bosses.stream(PROMOTE_ROWS).consume(({boss}) => {
            if (boss.phase === BossPhase.Second) return Unchanged;
            const fraction = bossStatsOf(this._bossesConfig, boss.kind).phaseTwoHitPointFraction;
            if ((hitPointsByKind.get(boss.kind) ?? NO_HIT_POINTS) > boss.maxHitPoints * fraction) return Unchanged;
            boss.phase = BossPhase.Second;
            return undefined;
        });
    }
}

export class BossBoundsSystem extends System {
    private _bosses = this.createEntityQuery([Boss, LocalPosition, SphereCollider]);
    private _arena!: SwarmArena;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HiveQueenSystem, JuggernautSystem, TwinLancerSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._bosses);
    }

    onUpdate(): void {
        this._arena = this.world.resources.get(SwarmArena);
        this._bosses.stream(BOUNDS_ROWS).consume(({collider, position}) => {
            const arena = this._arena, radius = collider.radiusUnits;
            const x = clampedTo(position.x, arenaLimitOf(arena.halfWidthUnits, radius));
            const y = clampedTo(position.y, arenaLimitOf(arena.halfHeightUnits, radius));
            if (x === position.x && y === position.y) return Unchanged;
            position.x = x;
            position.y = y;
            return undefined;
        });
    }
}

import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {requirePrefab} from "@jsengine/engine/scene";
import {FULL_TURN_RAD, HALF, MS_PER_SECOND} from "@jsengine/engine/math";
import {Boss, BossPhase, HiveQueen} from "./bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmState} from "../../generated/config";
import type {HiveQueenConfig} from "../../generated/config";
import {presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "../session";
import {playEnemyShotSounds} from "../audio/sounds";
import {ShipTargets, ShipTargetsSystem} from "../player/shipTargets";
import {EnemySeekSystem} from "../enemies/enemySeekSystem";
import {spawnScatteredAt} from "../enemies/enemySpawning";
import {BossPhaseSystem} from "./bossPhaseSystem";
import {bossesAct, fireEnemyShot, maxEnemiesAliveOf, RAD_PER_DEGREE} from "./bossActions";
import {FULL_ARENA_SCALE, SwarmArena} from "../arena/arena";
import {WeaverSystem} from "../enemies/weaverSystem";

const BROOD_FIELD = "SwarmConfig.bosses.hiveQueen.brood";
const SHOT_FIELD = "SwarmConfig.bosses.hiveQueen.shot";
const NO_SHOTS = 0;
const NO_DISTANCE = 0;
const QUEEN_ROWS = {read: {boss: Boss, enemy: Enemy}, write: {queen: HiveQueen, position: LocalPosition}};

export class HiveQueenSystem extends System {
    private _queens = this.createEntityQuery([HiveQueen, Boss, Enemy, LocalPosition]);
    private _enemies = this.createEntityQuery([Enemy]);
    private _config!: HiveQueenConfig;
    private _targets!: ShipTargets;
    private _buffer!: EntityCommandBuffer;
    private _maxEnemiesAlive = 0;
    private _patternScale = FULL_ARENA_SCALE;
    private _patternTimeScale = FULL_ARENA_SCALE;
    private _stepMs = 0;
    private _shots = NO_SHOTS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipTargetsSystem, EnemySeekSystem, BossPhaseSystem, WeaverSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._queens);
    }

    onUpdate(): void {
        if (!bossesAct(this.world)) return;
        this._config = this.world.resources.get(SwarmConfig).bosses.hiveQueen;
        this._maxEnemiesAlive = maxEnemiesAliveOf(this.world);
        const arena = this.world.resources.get(SwarmArena);
        this._patternScale = arena.patternScale;
        this._patternTimeScale = arena.patternTimeScale;
        this._targets = this.world.resources.getOrCreate(ShipTargets);
        this._buffer = commandBufferOf(this.world);
        this._stepMs = simulationStepMs(this.world);
        this._shots = NO_SHOTS;
        this._queens.stream(QUEEN_ROWS).consume(({boss, enemy, queen, position}) => {
            if (enemy.hitPoints <= 0) return Unchanged;
            const secondPhase = boss.phase === BossPhase.Second;
            this.hover(enemy.speedUnitsPerSecond, position);
            this.brood(queen, position.x, position.y, secondPhase);
            if (secondPhase) this.fireRing(queen, position.x, position.y);
            return undefined;
        });
        if (presentsEffects(this.world)) playEnemyShotSounds(this.world, this._shots);
    }

    private hover(speedUnitsPerSecond: number, position: LocalPosition): void {
        const targets = this._targets, x = position.x, y = position.y;
        const ship = targets.nearestTo(x, y);
        const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
        const distance = Math.hypot(dx, dy), gap = distance - this._config.holdDistanceUnits * this._patternScale;
        if (gap <= NO_DISTANCE || distance <= NO_DISTANCE) return;
        const step = Math.min(speedUnitsPerSecond * this._stepMs / MS_PER_SECOND, gap) / distance;
        position.x = x + dx * step;
        position.y = y + dy * step;
    }

    private brood(queen: HiveQueen, x: number, y: number, secondPhase: boolean): void {
        const config = this._config;
        queen.broodCooldownMs -= this._stepMs;
        if (queen.broodCooldownMs > 0) return;
        queen.broodCooldownMs += secondPhase ? config.phaseTwoBroodIntervalMs : config.broodIntervalMs;
        const count = Math.min(config.broodCount, this._maxEnemiesAlive - this._enemies.enabledEntityCount());
        if (count <= 0) return;
        const prefab = requirePrefab(config.brood, BROOD_FIELD, SWARM_CONFIG_FILE);
        for (let i = 0; i < count; i++) {
            spawnScatteredAt(this._buffer, this.world, prefab, x, y, queen.turnRad + i * FULL_TURN_RAD / count, config.broodScatterSpeedUnitsPerSecond * this._patternScale, config.broodScatterMs);
        }
    }

    private fireRing(queen: HiveQueen, x: number, y: number): void {
        const config = this._config;
        queen.ringCooldownMs -= this._stepMs;
        if (queen.ringCooldownMs > 0) return;
        queen.ringCooldownMs += config.ringIntervalMs * this._patternTimeScale;
        const prefab = requirePrefab(config.shot, SHOT_FIELD, SWARM_CONFIG_FILE), spacingRad = FULL_TURN_RAD / config.ringShots;
        for (let shot = config.ringGapShots; shot < config.ringShots; shot++) {
            fireEnemyShot(this._buffer, this.world, prefab, x, y, queen.turnRad + (shot + HALF) * spacingRad, config.ringShotSpeedUnitsPerSecond * this._patternScale);
            this._shots++;
        }
        queen.turnRad = (queen.turnRad + config.ringGapTurnDegrees * RAD_PER_DEGREE) % FULL_TURN_RAD;
    }
}

import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {requirePrefab} from "@jsengine/engine/scene";
import {FULL_TURN_RAD, HALF, MS_PER_SECOND} from "@jsengine/engine/math";
import {Boss, BossPhase, TwinLancer} from "./bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmState} from "../../generated/config";
import type {TwinLancersConfig} from "../../generated/config";
import {presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "../session";
import {playEnemyShotSounds} from "../audio/sounds";
import {SwarmArena} from "../arena/arena";
import {ShipTargets, ShipTargetsSystem} from "../player/shipTargets";
import {EnemySeekSystem} from "../enemies/enemySeekSystem";
import {BossPhaseSystem} from "./bossPhaseSystem";
import {bossesAct, fireEnemyShot, lancerOrbitRadiusUnits, RAD_PER_DEGREE} from "./bossActions";
import {TWIN_LANCER_BODIES} from "./bossWaves";
import {SparkFadeSystem} from "../combat/sparkFadeSystem";

const SHOT_FIELD = "SwarmConfig.bosses.twinLancers.shot";
const NO_SHOTS = 0;
const NO_DISTANCE = 0;
const ONE_SHOT = 1;
const ALIVE_ROWS = {read: {enemy: Enemy}};
const LANCER_ROWS = {read: {enemy: Enemy, collider: SphereCollider}, write: {boss: Boss, lancer: TwinLancer, position: LocalPosition}};

export class TwinLancerSystem extends System {
    private _lancers = this.createEntityQuery([TwinLancer, Boss, Enemy, LocalPosition, SphereCollider]);
    private _config!: TwinLancersConfig;
    private _targets!: ShipTargets;
    private _arena!: SwarmArena;
    private _buffer!: EntityCommandBuffer;
    private _stepMs = 0;
    private _stepSeconds = 0;
    private _alive = 0;
    private _enraged = false;
    private _shots = NO_SHOTS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipTargetsSystem, EnemySeekSystem, BossPhaseSystem, SparkFadeSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._lancers);
    }

    onUpdate(): void {
        if (!bossesAct(this.world)) return;
        this._config = this.world.resources.get(SwarmConfig).bosses.twinLancers;
        this._targets = this.world.resources.getOrCreate(ShipTargets);
        this._arena = this.world.resources.get(SwarmArena);
        this._buffer = commandBufferOf(this.world);
        this._stepMs = simulationStepMs(this.world);
        this._stepSeconds = this._stepMs / MS_PER_SECOND;
        this._shots = NO_SHOTS;
        this._alive = 0;
        this._lancers.stream(ALIVE_ROWS).consume(({enemy}) => {
            if (enemy.hitPoints > 0) this._alive++;
        });
        this._enraged = this._alive < TWIN_LANCER_BODIES;
        this._lancers.stream(LANCER_ROWS).consume(({enemy, collider, boss, lancer, position}) => {
            if (enemy.hitPoints <= 0) return Unchanged;
            if (this._enraged) boss.enraged = true;
            const secondPhase = boss.phase === BossPhase.Second;
            this.orbit(enemy.speedUnitsPerSecond, collider.radiusUnits, secondPhase, lancer, position);
            this.volley(secondPhase, lancer, position.x, position.y);
            return undefined;
        });
        if (presentsEffects(this.world)) playEnemyShotSounds(this.world, this._shots);
    }

    private orbitDegreesPerSecond(secondPhase: boolean): number {
        const config = this._config;
        if (this._enraged) return config.enragedOrbitDegreesPerSecond;
        return secondPhase ? config.phaseTwoOrbitDegreesPerSecond : config.orbitDegreesPerSecond;
    }

    private volleyIntervalMs(secondPhase: boolean): number {
        const config = this._config;
        if (this._enraged) return config.enragedVolleyIntervalMs;
        return secondPhase ? config.phaseTwoVolleyIntervalMs : config.volleyIntervalMs;
    }

    private orbit(speedUnitsPerSecond: number, radiusUnits: number, secondPhase: boolean, lancer: TwinLancer, position: LocalPosition): void {
        lancer.orbitRad = (lancer.orbitRad + this.orbitDegreesPerSecond(secondPhase) * RAD_PER_DEGREE * this._stepSeconds) % FULL_TURN_RAD;
        const orbit = lancerOrbitRadiusUnits(this._arena, this._config, radiusUnits), angle = lancer.orbitRad + lancer.orbitOffsetRad;
        const x = position.x, y = position.y;
        const dx = Math.cos(angle) * orbit - x, dy = Math.sin(angle) * orbit - y;
        const distance = Math.hypot(dx, dy);
        if (distance <= NO_DISTANCE) return;
        const step = Math.min(speedUnitsPerSecond * this._stepSeconds, distance) / distance;
        position.x = x + dx * step;
        position.y = y + dy * step;
    }

    private volley(secondPhase: boolean, lancer: TwinLancer, x: number, y: number): void {
        const config = this._config;
        lancer.volleyCooldownMs -= this._stepMs;
        if (lancer.volleyCooldownMs > 0) return;
        lancer.volleyCooldownMs += this.volleyIntervalMs(secondPhase) * this._arena.patternTimeScale;
        const targets = this._targets, ship = targets.nearestTo(x, y);
        const aimRad = Math.atan2(targets.yAt(ship) - y, targets.xAt(ship) - x);
        const shots = this._enraged ? config.enragedVolleyShots : config.volleyShots;
        const spacingRad = config.volleySpacingDegrees * RAD_PER_DEGREE;
        const prefab = requirePrefab(config.shot, SHOT_FIELD, SWARM_CONFIG_FILE);
        for (let shot = 0; shot < shots; shot++) {
            fireEnemyShot(this._buffer, this.world, prefab, x, y, aimRad + (shot - (shots - ONE_SHOT) * HALF) * spacingRad, config.shotSpeedUnitsPerSecond * this._arena.patternScale);
        }
        this._shots += shots;
    }
}

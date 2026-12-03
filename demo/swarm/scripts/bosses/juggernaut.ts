import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Boss, BossPhase, Juggernaut, JuggernautAction} from "./bossComponents";
import {Enemy, NORMAL_DAMAGE_TAKEN} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmState} from "../../generated/config";
import type {JuggernautConfig} from "../../generated/config";
import {simulationStepMs} from "../session";
import {SwarmArena} from "../arena/arena";
import {ShipTargets, ShipTargetsSystem} from "../player/shipTargets";
import {EnemySeekSystem} from "../enemies/enemySeekSystem";
import {arenaLimitOf, bossesAct, clampedTo} from "./bossActions";
import {BossPhaseSystem} from "./bossPhaseSystem";
import {HiveQueenSystem} from "./hiveQueen";

const MIRROR = 2;
const NO_DISTANCE = 0;
const JUGGERNAUT_ROWS = {read: {boss: Boss, collider: SphereCollider}, write: {juggernaut: Juggernaut, enemy: Enemy, position: LocalPosition}};

function bouncedInside(position: number, limit: number): number {
    return clampedTo(position > limit ? MIRROR * limit - position : -MIRROR * limit - position, limit);
}

export class JuggernautSystem extends System {
    private _juggernauts = this.createEntityQuery([Juggernaut, Boss, Enemy, LocalPosition, SphereCollider]);
    private _config!: JuggernautConfig;
    private _targets!: ShipTargets;
    private _arena!: SwarmArena;
    private _stepMs = 0;
    private _stepSeconds = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipTargetsSystem, EnemySeekSystem, BossPhaseSystem, HiveQueenSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._juggernauts);
    }

    onUpdate(): void {
        if (!bossesAct(this.world)) return;
        this._config = this.world.resources.get(SwarmConfig).bosses.juggernaut;
        this._targets = this.world.resources.getOrCreate(ShipTargets);
        this._arena = this.world.resources.get(SwarmArena);
        this._stepMs = simulationStepMs(this.world);
        this._stepSeconds = this._stepMs / MS_PER_SECOND;
        this._juggernauts.stream(JUGGERNAUT_ROWS).consume(({boss, collider, juggernaut, enemy, position}) => {
            if (enemy.hitPoints <= 0) return Unchanged;
            this.act(boss.phase === BossPhase.Second, collider.radiusUnits, juggernaut, enemy, position);
            return undefined;
        });
    }

    private act(secondPhase: boolean, radiusUnits: number, juggernaut: Juggernaut, enemy: Enemy, position: LocalPosition): void {
        const config = this._config;
        juggernaut.actionRemainingMs -= this._stepMs;
        switch (juggernaut.action) {
            case JuggernautAction.Advancing: {
                this.advance(enemy.speedUnitsPerSecond, position);
                if (juggernaut.actionRemainingMs > 0) return;
                this.aim(juggernaut, position.x, position.y);
                juggernaut.action = JuggernautAction.Telegraphing;
                juggernaut.actionRemainingMs = (secondPhase ? config.phaseTwoTelegraphMs : config.telegraphMs) * this._arena.patternTimeScale;
                return;
            }
            case JuggernautAction.Telegraphing: {
                if (juggernaut.actionRemainingMs > 0) return;
                juggernaut.action = JuggernautAction.Charging;
                juggernaut.actionRemainingMs = config.chargeMs;
                return;
            }
            case JuggernautAction.Charging: {
                const stoppedAtWall = this.charge(secondPhase, radiusUnits, juggernaut, position);
                if (juggernaut.actionRemainingMs > 0 && !stoppedAtWall) return;
                juggernaut.action = JuggernautAction.Recovering;
                juggernaut.actionRemainingMs = config.weakPointMs * this._arena.patternTimeScale;
                enemy.damageTakenMultiplier = config.weakPointDamageMultiplier;
                return;
            }
            case JuggernautAction.Recovering: {
                if (juggernaut.actionRemainingMs > 0) return;
                juggernaut.action = JuggernautAction.Advancing;
                juggernaut.actionRemainingMs = config.advanceMs * this._arena.patternTimeScale;
                enemy.damageTakenMultiplier = NORMAL_DAMAGE_TAKEN;
                return;
            }
        }
    }

    private advance(speedUnitsPerSecond: number, position: LocalPosition): void {
        const targets = this._targets, x = position.x, y = position.y;
        const ship = targets.nearestTo(x, y);
        const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
        const distance = Math.hypot(dx, dy);
        if (distance <= NO_DISTANCE) return;
        const step = Math.min(speedUnitsPerSecond * this._stepSeconds, distance) / distance;
        position.x = x + dx * step;
        position.y = y + dy * step;
    }

    private aim(juggernaut: Juggernaut, x: number, y: number): void {
        const targets = this._targets, ship = targets.nearestTo(x, y);
        const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
        const distance = Math.hypot(dx, dy);
        if (distance <= NO_DISTANCE) return;
        juggernaut.chargeX = dx / distance;
        juggernaut.chargeY = dy / distance;
    }

    private charge(secondPhase: boolean, radiusUnits: number, juggernaut: Juggernaut, position: LocalPosition): boolean {
        const config = this._config, arena = this._arena;
        const step = (secondPhase ? config.phaseTwoChargeSpeedUnitsPerSecond : config.chargeSpeedUnitsPerSecond) * arena.patternScale * this._stepSeconds;
        const limitX = arenaLimitOf(arena.halfWidthUnits, radiusUnits), limitY = arenaLimitOf(arena.halfHeightUnits, radiusUnits);
        let x = position.x + juggernaut.chargeX * step, y = position.y + juggernaut.chargeY * step;
        let stoppedAtWall = false;
        if (Math.abs(x) > limitX) {
            if (secondPhase) juggernaut.chargeX = -juggernaut.chargeX;
            else stoppedAtWall = true;
            x = secondPhase ? bouncedInside(x, limitX) : clampedTo(x, limitX);
        }
        if (Math.abs(y) > limitY) {
            if (secondPhase) juggernaut.chargeY = -juggernaut.chargeY;
            else stoppedAtWall = true;
            y = secondPhase ? bouncedInside(y, limitY) : clampedTo(y, limitY);
        }
        position.x = x;
        position.y = y;
        return stoppedAtWall;
    }
}

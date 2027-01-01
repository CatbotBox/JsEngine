import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Boss, BossPhase} from "./bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {BossKind, SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import type {BossesConfig} from "../../generated/resources";
import {WaveSystem} from "../waves/waveSystem";
import {bossStatsOf} from "./bossWaves";

const NO_HIT_POINTS = 0;
const PHASE_ROWS = {read: {boss: Boss, enemy: Enemy}};
const PROMOTE_ROWS = {write: {boss: Boss}};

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

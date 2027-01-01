import {BeforeTranslationSystemGroup, commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import type {Color} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Boss, BossPhase, Juggernaut, JuggernautAction} from "./bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import type {BossesConfig} from "../../generated/resources";
import {isConnectedClient, presentsEffects, simulationStepMs} from "../session";
import {HitFlashes} from "../fx/hitFlashes";
import {EnemyLookSystem} from "../fx/enemyLookSystem";
import {BossBoundsSystem} from "./bossBoundsSystem";
import {BossPhaseSystem} from "./bossPhaseSystem";
import {bossStatsOf} from "./bossWaves";
import {JuggernautSystem} from "./juggernaut";
import {TwinLancerSystem} from "./twinLancers";
import {presentBossDefeat} from "./bossDefeat";

const BLINK_PHASES = 2;
const LOOK_ROWS = {read: {collider: SphereCollider, position: LocalPosition}, write: {boss: Boss, enemy: Enemy, sprite: Sprite}, optional: {juggernaut: Juggernaut}};

export class BossLookSystem extends System {
    private _bosses = this.createEntityQuery([Boss, Enemy, Sprite, LocalPosition, SphereCollider]);
    private _config!: BossesConfig;
    private _flashes!: HitFlashes;
    private _buffer!: EntityCommandBuffer;
    private _stepMs = 0;
    private _observesDefeats = false;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [EnemyLookSystem, BossPhaseSystem, JuggernautSystem, TwinLancerSystem, BossBoundsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._bosses);
    }

    onUpdate(): void {
        if (!presentsEffects(this.world)) return;
        this._config = this.world.resources.get(SwarmConfig).bosses;
        this._flashes = this.world.resources.getOrCreate(HitFlashes);
        this._buffer = commandBufferOf(this.world);
        this._stepMs = simulationStepMs(this.world);
        this._observesDefeats = isConnectedClient(this.world);
        this._bosses.stream(LOOK_ROWS).consume(({collider, position, boss, enemy, sprite, juggernaut}) => {
            if (this._observesDefeats) this.observeDefeat(boss, enemy.hitPoints, position.x, position.y, collider.radiusUnits);
            return this.look(boss, enemy, sprite, juggernaut);
        });
    }

    private observeDefeat(boss: Boss, hitPoints: number, x: number, y: number, radiusUnits: number): void {
        const shown = boss.shownHitPoints;
        boss.shownHitPoints = hitPoints;
        if (shown > 0 && hitPoints <= 0) presentBossDefeat(this._buffer, this.world, x, y, radiusUnits);
    }

    private look(boss: Boss, enemy: Enemy, sprite: Sprite, juggernaut: Readonly<Juggernaut> | undefined): typeof Unchanged | undefined {
        if (enemy.hitPoints <= 0) return Unchanged;
        const rest = this.restTintOf(boss), flash = this.flashTintOf(juggernaut);
        let tint = rest;
        if (flash === undefined) boss.flashElapsedMs = 0;
        else {
            boss.flashElapsedMs += this._stepMs;
            if (Math.floor(boss.flashElapsedMs / this._config.juggernaut.flashIntervalMs) % BLINK_PHASES === 0) tint = flash;
        }
        const restChanged = enemy.woundedTint !== rest;
        if (restChanged) enemy.woundedTint = rest;
        if (this._flashes.isFlashImage(sprite.image) || sprite.tint === tint) return restChanged ? undefined : Unchanged;
        sprite.tint = tint;
        return undefined;
    }

    private restTintOf(boss: Boss): Color {
        if (boss.enraged) return this._config.twinLancers.enragedTint;
        const stats = bossStatsOf(this._config, boss.kind);
        return boss.phase === BossPhase.Second ? stats.phaseTwoTint : stats.tint;
    }

    private flashTintOf(juggernaut: Readonly<Juggernaut> | undefined): Color | undefined {
        if (juggernaut === undefined) return undefined;
        if (juggernaut.action === JuggernautAction.Telegraphing) return this._config.juggernaut.telegraphTint;
        if (juggernaut.action === JuggernautAction.Recovering) return this._config.juggernaut.weakPointTint;
        return undefined;
    }
}

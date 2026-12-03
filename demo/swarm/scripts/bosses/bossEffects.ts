import {BeforeTranslationSystemGroup, commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor, World} from "@jsengine/engine/core";
import {SphereCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import type {Rgb} from "@jsengine/engine/scene";
import {Boss, BossPhase, Enemy, ExplosionChain, Juggernaut, JuggernautAction, SwarmEffect} from "../components";
import {SwarmConfig, SwarmState} from "../../generated/config";
import type {BossesConfig} from "../../generated/config";
import {isConnectedClient, isNetworked, presentsEffects, simulationStepMs} from "../session";
import {playBossDefeatedSound} from "../audio/sounds";
import {rumbleOnBossDefeated} from "../fx/rumble";
import {HitFlashes, startHitStop, startShake} from "../fx/feel";
import {spawnExplosionAt} from "../combat/combat";
import {EnemyLookSystem} from "../fx/observedEffects";
import {bossOf, BossPhaseSystem, bossStatsOf} from "./bosses";
import {JuggernautSystem} from "./juggernaut";
import {TwinLancerSystem} from "./twinLancers";

const BLINK_PHASES = 2;
const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const FIRST_EXPLOSION = 1;
const MIN_EXPLOSIONS = 1;
const NO_RADIUS = 0;
const CHAIN_ENTITY_NAME = "boss explosion";
const LOOK_ROWS = {read: {collider: SphereCollider, position: LocalPosition}, write: {boss: Boss, enemy: Enemy, sprite: Sprite}, optional: {juggernaut: Juggernaut}};
const CHAIN_ROWS = {write: {chain: ExplosionChain}};
const WITH_ENTITIES = {includeEntity: true} as const;

export function presentBossDefeat(buffer: EntityCommandBuffer, world: World, x: number, y: number, radiusUnits: number): void {
    const defeat = world.resources.get(SwarmConfig).bosses.defeat, state = world.resources.get(SwarmState);
    const chain = new ExplosionChain();
    chain.xUnits = x;
    chain.yUnits = y;
    chain.radiusUnits = radiusUnits;
    chain.remaining = Math.max(MIN_EXPLOSIONS, defeat.explosions);
    chain.intervalMs = defeat.durationMs / chain.remaining;
    buffer.createEntity(CHAIN_ENTITY_NAME, [chain, new SwarmEffect()]);
    startShake(state, defeat.shake);
    if (!isNetworked(world)) startHitStop(state, defeat.hitStopMs);
    playBossDefeatedSound(world);
    rumbleOnBossDefeated(world);
}

export function presentDefeatIfBoss(buffer: EntityCommandBuffer, world: World, entity: Entity): void {
    if (bossOf(world, entity) === undefined) return;
    const position = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition);
    if (position === undefined) return;
    const radius = world.entityManager.getComponent<SphereCollider>(entity, SphereCollider)?.radiusUnits ?? NO_RADIUS;
    presentBossDefeat(buffer, world, position.x, position.y, radius);
}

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
        return [EnemyLookSystem, BossPhaseSystem, JuggernautSystem, TwinLancerSystem];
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

    private restTintOf(boss: Boss): Rgb {
        if (boss.enraged) return this._config.twinLancers.enragedTint;
        const stats = bossStatsOf(this._config, boss.kind);
        return boss.phase === BossPhase.Second ? stats.phaseTwoTint : stats.tint;
    }

    private flashTintOf(juggernaut: Readonly<Juggernaut> | undefined): Rgb | undefined {
        if (juggernaut === undefined) return undefined;
        if (juggernaut.action === JuggernautAction.Telegraphing) return this._config.juggernaut.telegraphTint;
        if (juggernaut.action === JuggernautAction.Recovering) return this._config.juggernaut.weakPointTint;
        return undefined;
    }
}

export class ExplosionChainSystem extends System {
    private _chains = this.createEntityQuery([ExplosionChain]);
    private _buffer!: EntityCommandBuffer;
    private _elapsedMs = 0;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BossLookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._chains);
    }

    onUpdate(): void {
        this._buffer = commandBufferOf(this.world);
        this._elapsedMs = this.world.time.deltaTimeMs;
        this._chains.stream(CHAIN_ROWS, WITH_ENTITIES).consume(({entity, chain}) => {
            chain.cooldownMs -= this._elapsedMs;
            while (chain.cooldownMs <= 0 && chain.remaining > 0) {
                this.explode(chain);
                chain.cooldownMs += chain.intervalMs;
            }
            if (chain.remaining <= 0) this._buffer.destroyEntity(entity);
        });
    }

    private explode(chain: ExplosionChain): void {
        const total = chain.fired + chain.remaining;
        const distance = chain.radiusUnits * Math.sqrt((chain.fired + FIRST_EXPLOSION) / total);
        const angle = chain.fired * GOLDEN_ANGLE_RAD;
        spawnExplosionAt(this._buffer, this.world, chain.xUnits + Math.cos(angle) * distance, chain.yUnits + Math.sin(angle) * distance);
        chain.fired++;
        chain.remaining--;
    }
}

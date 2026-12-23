import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {ExplosionChain} from "./bossComponents";
import {SwarmConfig} from "../../generated/config";
import {spawnEffectAt} from "../fx/effects";
import {scatterDebris} from "../looks/motes";
import {BossLookSystem} from "./bossLookSystem";
import {playBurstSound} from "../audio/sounds";

const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const FIRST_EXPLOSION = 1;
const EXPLOSIONS_PER_BURST_SOUND = 3;
const BOSS_EXPLOSION_FIELD = "SwarmConfig.explosion.bossPrefab";
const CHAIN_ROWS = {write: {chain: ExplosionChain}};
const WITH_ENTITIES = {includeEntity: true} as const;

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
        const x = chain.xUnits + Math.cos(angle) * distance, y = chain.yUnits + Math.sin(angle) * distance, config = this.world.resources.get(SwarmConfig);
        spawnEffectAt(this._buffer, this.world, config.explosion.bossPrefab, BOSS_EXPLOSION_FIELD, x, y);
        scatterDebris(this.world, x, y, config.motes.shardsPerBossExplosion, WHITE_RGB);
        chain.fired++;
        if (chain.fired % EXPLOSIONS_PER_BURST_SOUND === 0) playBurstSound(this.world);
        chain.remaining--;
    }
}

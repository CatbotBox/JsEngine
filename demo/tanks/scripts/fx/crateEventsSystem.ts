import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import type {BurstConfig} from "../../generated/config";
import {Crate} from "../components";
import {CrateLook} from "../look/lookComponents";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {TanksEffects} from "./effects";
import {SightingLog, UNSEEN_VALUE} from "./sightingLog";

const CRATE_ROWS = {read: {crate: Crate, position: LocalPosition}, write: {look: CrateLook}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOTHING_LOGGED = 0;
const LAST_HIT_POINT = 1;
const NO_TIME = 0;

export class CrateEventsSystem extends System {
    private _crates = this.createEntityQuery([Crate, CrateLook, LocalPosition]);
    private readonly _log = new SightingLog();
    private _effects!: TanksEffects;
    private _sounds!: TankSoundPlayer;
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _elapsedMs = NO_TIME;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._effects = this.world.resources.getOrCreate(TanksEffects);
        this._sounds = this.world.resources.getOrCreate(TankSoundPlayer);
    }

    onUpdate(): void {
        const log = this._log;
        if (log.count === NOTHING_LOGGED && !this._crates.hasEntity()) return;
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._elapsedMs = this.world.time.deltaTimeMs;
        log.beginSweep();
        this._crates.stream(CRATE_ROWS, WITH_ENTITIES).consume(({entity, crate, position, look}) => this.observe(entity, crate.hitPoints, position.x, position.y, look));
        for (let index = log.count - 1; index >= 0; index--) {
            if (!log.isGoneAt(index)) continue;
            if (log.values[index] <= LAST_HIT_POINT) {
                this.burst(this._config.effects.crateDebris, log.xs[index], log.ys[index]);
                this._sounds.playAt(this.world, this._config.sounds.crateBreak, log.xs[index], log.ys[index]);
            }
            log.removeAt(index);
        }
    }

    private observe(entity: Entity, hitPoints: number, x: number, y: number, look: CrateLook): void {
        const shownHitPoints = this._log.sight(entity, x, y, hitPoints);
        look.flashRemainingMs = Math.max(NO_TIME, look.flashRemainingMs - this._elapsedMs);
        if (shownHitPoints === UNSEEN_VALUE || hitPoints >= shownHitPoints) return;
        look.flashRemainingMs = this._config.feel.crateFlashMs;
        this.burst(this._config.effects.crateHit, x, y);
        this._sounds.playAt(this.world, this._config.sounds.crateHit, x, y);
    }

    private burst(bursts: readonly BurstConfig[], x: number, y: number): void {
        this._effects.spawnBursts(this.world, this._buffer, this._config.effects.randomSeed, bursts, x, y);
    }
}

import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import type {BurstConfig} from "../../generated/config";
import {Crate} from "../components";
import {CrateLook} from "../look/lookComponents";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {fineArtOf} from "../art/tanksArt";
import {DecalKind, Decals} from "./decals";
import type {DecalPool} from "./decals";
import {TanksEffects} from "./effects";
import {SightingLog, UNSEEN_VALUE} from "./sightingLog";
import {tickSecondsOf} from "../session";
import {OwnShellImpacts} from "./ownShellImpacts";
import {ShellEventsSystem} from "./shellEventsSystem";
import {rumbleEveryPad} from "./rumble";
import {effectStepMs} from "./effectClock";

const CRATE_ROWS = {read: {crate: Crate, position: LocalPosition, collider: AABBCollider}, write: {look: CrateLook}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOTHING_LOGGED = 0;
const LAST_HIT_POINT = 1;
const NO_TIME = 0;
const NO_REACH = 0;

export class CrateEventsSystem extends System {
    private _crates = this.createEntityQuery([Crate, CrateLook, LocalPosition, AABBCollider]);
    private readonly _log = new SightingLog();
    private _effects!: TanksEffects;
    private _sounds!: TankSoundPlayer;
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _splinters!: DecalPool;
    private _pilesPlaced = 0;
    private _elapsedMs = NO_TIME;
    private _effectStepMs = NO_TIME;
    private _crateReachUnits = NO_REACH;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup, ShellEventsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._effects = this.world.resources.getOrCreate(TanksEffects);
        this._sounds = this.world.resources.getOrCreate(TankSoundPlayer);
        this._splinters = this.world.resources.getOrCreate(Decals).of(DecalKind.Splinters);
    }

    onUpdate(): void {
        const log = this._log;
        if (log.count === NOTHING_LOGGED && !this._crates.hasEntity()) return;
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._elapsedMs = this.world.time.deltaTimeMs;
        this._effectStepMs = effectStepMs(this.world);
        log.beginSweep();
        this._crates.stream(CRATE_ROWS, WITH_ENTITIES).consume(({entity, crate, position, collider, look}) => {
            this._crateReachUnits = Math.max(this._crateReachUnits, collider.halfExtentX, collider.halfExtentY);
            this.observe(entity, crate.hitPoints, position.x, position.y, look);
        });
        const impacts = this.world.resources.getOrCreate(OwnShellImpacts), shell = this._config.shell;
        const reach = this._crateReachUnits + shell.radiusUnits + shell.speedUnitsPerSecond * tickSecondsOf(this.world);
        for (let index = log.count - 1; index >= 0; index--) {
            if (!log.isGoneAt(index)) continue;
            if (log.values[index] <= LAST_HIT_POINT) {
                this.burst(this._config.effects.crateDebris, log.xs[index], log.ys[index]);
                this.scatterSplinters(log.xs[index], log.ys[index]);
                this._sounds.playAt(this.world, this._config.sounds.crateBreak, log.xs[index], log.ys[index]);
                if (impacts.takeNear(log.xs[index], log.ys[index], reach)) rumbleEveryPad(this.world, this._config.feel.crateBreakRumble);
            }
            log.removeAt(index);
        }
    }

    private observe(entity: Entity, hitPoints: number, x: number, y: number, look: CrateLook): void {
        const shownHitPoints = this._log.sight(entity, x, y, hitPoints);
        look.flashRemainingMs = Math.max(NO_TIME, look.flashRemainingMs - this._elapsedMs);
        look.wobbleRemainingMs = Math.max(NO_TIME, look.wobbleRemainingMs - this._effectStepMs);
        if (shownHitPoints === UNSEEN_VALUE || hitPoints >= shownHitPoints) return;
        look.flashRemainingMs = this._config.feel.crateFlashMs;
        look.wobbleRemainingMs = this._config.feel.crateWobble.durationMs;
        this.burst(this._config.effects.crateHit, x, y);
        this._sounds.playAt(this.world, this._config.sounds.crateHit, x, y);
    }

    private scatterSplinters(x: number, y: number): void {
        const art = fineArtOf(this.world);
        if (art !== undefined) this._splinters.place(this.world, this._buffer, this._config.effects.splinters, x, y, art.splinterPile(this._pilesPlaced++));
    }

    private burst(bursts: readonly BurstConfig[], x: number, y: number): void {
        this._effects.spawnBursts(this.world, this._buffer, this._config.effects.randomSeed, bursts, x, y);
    }
}

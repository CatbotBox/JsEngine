import type {VariedSound} from "@jsengine/engine/audio";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import type {BurstConfig, EffectsConfig, TankKind, TankSoundsConfig} from "../../generated/config";
import {ArenaBlocks, NO_BLOCK} from "../arenaBlocks";
import {fineArtOf} from "../art/tanksArt";
import type {TanksArt} from "../art/tanksArt";
import {directionIndexOf, headingToward} from "../directions";
import {isExpired, Shell} from "../components";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {TanksEffects} from "./effects";
import {SightingLog, UNSEEN_VALUE} from "./sightingLog";
import {OwnShellImpacts} from "./ownShellImpacts";
import {ShotsFired} from "./shotsFired";
import {DecalKind, Decals} from "./decals";
import type {DecalPool} from "./decals";
import {isSoloSimulationHeld} from "./effectClock";

const SHELL_ROWS = {read: {shell: Shell, position: LocalPosition}, optional: {owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOTHING_LOGGED = 0;
const NO_CLIPS = 0;
const NO_RISE = 0;
const NO_DIRECTION = 0;
const MARK_REACH_UNITS = 0.75;
const MARK_INSET_UNITS = 0.45;

export class ShellEventsSystem extends System {
    private _shells = this.createEntityQuery([Shell, LocalPosition]);
    private readonly _log = new SightingLog();
    private _effects!: TanksEffects;
    private _sounds!: TankSoundPlayer;
    private _config!: EffectsConfig;
    private _soundsConfig!: TankSoundsConfig;
    private _kinds: readonly TankKind[] = [];
    private _buffer!: EntityCommandBuffer;
    private _impacts!: OwnShellImpacts;
    private _shots!: ShotsFired;
    private _trails!: DecalPool;
    private _wallMarks!: DecalPool;
    private _blocks!: ArenaBlocks;
    private _art: TanksArt | undefined;
    private _marksPlaced = 0;
    private _shellReachUnits = 0;
    private _trailing = false;
    private readonly _ownShells = new Set<Entity>();
    private _localOwner = NO_GHOST_OWNER;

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
        this._impacts = this.world.resources.getOrCreate(OwnShellImpacts);
        this._shots = this.world.resources.getOrCreate(ShotsFired);
        this._trails = this.world.resources.getOrCreate(Decals).of(DecalKind.ShellTrail);
        this._wallMarks = this.world.resources.getOrCreate(Decals).of(DecalKind.WallMark);
        this._blocks = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        const log = this._log, config = this.world.resources.get(TanksConfig);
        this._shots.clear();
        this._impacts.age(this.world.time.deltaTimeMs, config.feel.crateBreakCreditMs);
        if (log.count === NOTHING_LOGGED && !this._shells.hasEntity()) return;
        this._localOwner = localGhostOwnerOf(this.world);
        this._config = config.effects;
        this._art = fineArtOf(this.world);
        this._shellReachUnits = config.shell.radiusUnits + MARK_REACH_UNITS;
        this._soundsConfig = config.sounds;
        this._kinds = config.tankKinds;
        this._buffer = commandBufferOf(this.world);
        this._trailing = !isSoloSimulationHeld(this.world);
        log.beginSweep();
        this._shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell, position, owner}) => this.observe(entity, shell, position.x, position.y, owner?.connectionId ?? NO_GHOST_OWNER));
        for (let index = log.count - 1; index >= 0; index--) {
            if (!log.isGoneAt(index)) continue;
            if (!log.isMarkedAt(index)) this.burst(this._config.shellBurst, log.xs[index], log.ys[index]);
            this.recordOwnImpact(log.entityAt(index), log.xs[index], log.ys[index]);
            log.removeAt(index);
        }
    }

    private observe(entity: Entity, shell: Readonly<Shell>, x: number, y: number, ownerId: number): void {
        const log = this._log, shownWallHits = log.sight(entity, x, y, shell.wallHits);
        const direction = directionIndexOf(headingToward(shell.stepXUnits, shell.stepYUnits));
        if (shownWallHits === UNSEEN_VALUE) {
            if (ownerId === this._localOwner) this._ownShells.add(entity);
            this.burst(this._config.muzzleFlash, x, y, direction);
            this.burst(this._config.muzzleSmoke, x, y, direction);
            this._shots.record(x, y);
            this._sounds.playAt(this.world, this.fireSoundOf(shell.kind), x, y);
        } else if (shell.wallHits > shownWallHits && !isExpired(shell)) {
            this.burst(this._config.wallSparks, x, y, direction);
            this.markWall(x, y);
            this._sounds.playAt(this.world, this._soundsConfig.shellBounce, x, y);
        } else if (this._trailing && !isExpired(shell)) {
            this._trails.place(this.world, this._buffer, this._config.shellTrail, x, y, this._art?.shellTrail(direction));
        }
        if (!isExpired(shell) || log.isMarked(entity)) return;
        log.mark(entity);
        this.burst(this._config.shellBurst, x, y, direction);
        this.markWall(x, y);
        this.recordOwnImpact(entity, x, y);
    }

    private markWall(x: number, y: number): void {
        const reach = this._shellReachUnits, blocks = this._blocks, block = blocks.blockOverlapping(x, y, reach, reach);
        if (this._art === undefined || block === NO_BLOCK) return;
        const markX = Math.max(blocks.minXAt(block) + MARK_INSET_UNITS, Math.min(blocks.maxXAt(block) - MARK_INSET_UNITS, x));
        const markY = Math.max(blocks.minYAt(block) + MARK_INSET_UNITS, Math.min(blocks.maxYAt(block) - MARK_INSET_UNITS, y));
        this._wallMarks.place(this.world, this._buffer, this._config.wallMark, markX, markY, this._art.wallMark(this._marksPlaced++));
    }

    private fireSoundOf(kind: number): VariedSound {
        const kindSound = this._kinds[kind]?.fireSound;
        return kindSound === undefined || kindSound.clips.length === NO_CLIPS ? this._soundsConfig.fire : kindSound;
    }

    private recordOwnImpact(entity: Entity, x: number, y: number): void {
        if (this._ownShells.delete(entity)) this._impacts.record(x, y);
    }

    private burst(bursts: readonly BurstConfig[], x: number, y: number, direction: number = NO_DIRECTION): void {
        this._effects.spawnBursts(this.world, this._buffer, this._config.randomSeed, bursts, x, y, NO_RISE, direction);
    }
}

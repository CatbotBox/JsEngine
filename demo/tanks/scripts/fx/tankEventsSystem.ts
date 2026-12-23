import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import {CameraShakeSystem, shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Camera, ScreenSize, WorldViewRect, worldViewRectInto} from "@jsengine/engine/rendering";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import {isAlive, NO_PLAYER, Tank} from "../components";
import {killScoreMultiplierOf} from "../campaign";
import {killPointsOf} from "../flow/runScoring";
import {playsCampaign, isSolo} from "../session";
import {TankLook, TankSighting} from "../look/lookComponents";
import {tankTintOf} from "../look/playerTints";
import {fineArtOf} from "../art/tanksArt";
import {DecalKind, Decals} from "./decals";
import type {DecalPool} from "./decals";
import {spawnShimmer} from "./spawnShimmer";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {TanksEffects} from "./effects";
import {HitStop} from "./hitStop";
import {KillPopup, KillPopups} from "./killPopups";
import {rumbleWhereOn} from "./rumble";

const NO_TIME = 0;
const NO_KILLS = 0;
const ONE_KILL = 1;
const NO_BLASTS = 0;
const NO_POSITION = Number.NaN;
const WHOLE = 1;
const WITH_ENTITIES = {includeEntity: true} as const;
const TANK_ROWS = {read: {tank: Tank, position: LocalPosition}, write: {look: TankLook}, optional: {owner: GhostOwner}};

export class TankEventsSystem extends System {
    private _tanks = this.createEntityQuery([Tank, TankLook, LocalPosition]);
    private _livePopups = this.createEntityQuery([KillPopup]);
    private _cameras = this.createEntityQuery([Camera, ScreenSize, LocalPosition]);
    private readonly _view = new WorldViewRect();
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _effects!: TanksEffects;
    private _sounds!: TankSoundPlayer;
    private _popups!: KillPopups;
    private _scorches!: DecalPool;
    private _localOwner = NO_GHOST_OWNER;
    private _elapsedMs = NO_TIME;
    private _ownTank: Entity = NULL_ENTITY;
    private _ownKills = NO_KILLS;
    private _ownX = NO_POSITION;
    private _ownY = NO_POSITION;
    private readonly _blastXs: number[] = [];
    private readonly _blastYs: number[] = [];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [CameraShakeSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._tanks);
        this._effects = this.world.resources.getOrCreate(TanksEffects);
        this._sounds = this.world.resources.getOrCreate(TankSoundPlayer);
        this._popups = this.world.resources.getOrCreate(KillPopups);
        this._scorches = this.world.resources.getOrCreate(Decals).of(DecalKind.Scorch);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._localOwner = localGhostOwnerOf(this.world);
        this._elapsedMs = this.world.time.deltaTimeMs;
        this._ownX = this._ownY = NO_POSITION;
        this._blastXs.length = this._blastYs.length = NO_BLASTS;
        this._tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, tank, position, look, owner}) => {
            const ownerId = owner?.connectionId ?? NO_GHOST_OWNER;
            if (ownerId === this._localOwner && tank.playerNumber !== NO_PLAYER) this.observeOwnTank(entity, tank.kills, position.x, position.y);
            this.observe(tank, position.x, position.y, look, ownerId);
            look.flashRemainingMs = Math.max(NO_TIME, look.flashRemainingMs - this._elapsedMs);
        });
        this.shakeForNearbyBlasts();
        this.presentKillPopups();
    }

    private observe(tank: Readonly<Tank>, x: number, y: number, look: TankLook, ownerId: number): void {
        const alive = isAlive(tank), feel = this._config.feel;
        if (alive && look.sighting !== TankSighting.Alive) {
            if (look.sighting === TankSighting.Destroyed) this._sounds.playAt(this.world, this._config.sounds.respawn, x, y);
            look.sighting = TankSighting.Alive;
            look.flashRemainingMs = NO_TIME;
            spawnShimmer(this.world, this._buffer, this._config.effects.spawnShimmer, x, y, tankTintOf(this._config, tank.playerNumber, tank.botStyle));
            return;
        }
        if (alive || look.sighting === TankSighting.Destroyed) return;
        const seenAlive = look.sighting === TankSighting.Alive;
        look.sighting = TankSighting.Destroyed;
        if (!seenAlive) return;
        look.flashRemainingMs = feel.hitFlashMs + this._elapsedMs;
        const effects = this._config.effects;
        this._effects.spawnBursts(this.world, this._buffer, effects.randomSeed, effects.tankExplosion, x, y);
        this._scorches.place(this.world, this._buffer, effects.scorch, x, y, fineArtOf(this.world)?.scorch(tank.kills + Math.round(x)));
        this._sounds.playAt(this.world, this._config.sounds.tankExplosion, x, y);
        if (tank.playerNumber === NO_PLAYER) this._popups.recordVictim(x, y);
        if (ownerId !== this._localOwner || tank.playerNumber === NO_PLAYER) {
            this._blastXs.push(x);
            this._blastYs.push(y);
            return;
        }
        shakeCamera(this.world, feel.ownDeathShake, feel.shakeScale);
        rumbleWhereOn(this.world, feel.ownDeathRumble);
    }

    private observeOwnTank(entity: Entity, kills: number, x: number, y: number): void {
        const newKills = entity === this._ownTank && kills > this._ownKills ? kills - this._ownKills : NO_KILLS;
        if (entity !== this._ownTank || kills > this._ownKills || kills === NO_KILLS) this._ownKills = kills;
        this._ownTank = entity;
        this._ownX = x;
        this._ownY = y;
        if (newKills === NO_KILLS) return;
        const feel = this._config.feel;
        rumbleWhereOn(this.world, feel.killRumble);
        this._popups.recordKills(newKills);
        if (isSolo(this.world)) this.world.resources.getOrCreate(HitStop).start(feel.hitStopFrames);
    }

    private shakeForNearbyBlasts(): void {
        if (this._blastXs.length === NO_BLASTS || Number.isNaN(this._ownX)) return;
        const feel = this._config.feel, range = feel.nearbyExplosionRangeUnits;
        for (let blast = 0; blast < this._blastXs.length; blast++) {
            const distance = Math.hypot(this._blastXs[blast] - this._ownX, this._blastYs[blast] - this._ownY);
            if (distance < range) shakeCamera(this.world, feel.nearbyExplosionShake, feel.shakeScale * (WHOLE - distance / range));
        }
    }

    private presentKillPopups(): void {
        const config = this._config.feel.killPopup;
        if (this._popups.pendingKills > NO_KILLS && playsCampaign(this.world)) {
            const points = killPointsOf(this._config.scoring, ONE_KILL, killScoreMultiplierOf(this.world));
            this._popups.present(this.world, this._buffer, config, points, this._livePopups.entityCountIncludingDisabled(), this.topmostPopupYUnits());
        }
        this._popups.age(this._elapsedMs, config.matchWindowMs);
    }

    private topmostPopupYUnits(): number {
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize, position: LocalPosition});
        if (camera === undefined) return Number.NEGATIVE_INFINITY;
        const config = this._config.feel.killPopup, view = worldViewRectInto(this._view, camera.position.x, camera.position.y, camera.screenSize.x, camera.screenSize.y);
        return view.yMin + config.topMarginUnits + config.riseUnitsPerSecond * config.durationMs / MS_PER_SECOND;
    }
}

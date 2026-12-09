import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import {isAlive, NO_PLAYER, Tank} from "../components";
import {TankLook, TankSighting} from "../look/lookComponents";
import {CameraShake} from "./cameraShake";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {TanksEffects} from "./effects";
import {rumbleEveryPad} from "./rumble";

const NO_TIME = 0;
const NO_KILLS = 0;
const WITH_ENTITIES = {includeEntity: true} as const;
const TANK_ROWS = {read: {tank: Tank, position: LocalPosition}, write: {look: TankLook}, optional: {owner: GhostOwner}};

export class TankEventsSystem extends System {
    private _tanks = this.createEntityQuery([Tank, TankLook, LocalPosition]);
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _effects!: TanksEffects;
    private _sounds!: TankSoundPlayer;
    private _localOwner = NO_GHOST_OWNER;
    private _elapsedMs = NO_TIME;
    private _ownTank: Entity = NULL_ENTITY;
    private _ownKills = NO_KILLS;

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
        this.requireAnyForUpdate(this._tanks);
        this._effects = this.world.resources.getOrCreate(TanksEffects);
        this._sounds = this.world.resources.getOrCreate(TankSoundPlayer);
        this.world.resources.getOrCreate(CameraShake);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._localOwner = localGhostOwnerOf(this.world);
        this._elapsedMs = this.world.time.deltaTimeMs;
        this._tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, tank, position, look, owner}) => {
            const ownerId = owner?.connectionId ?? NO_GHOST_OWNER;
            if (ownerId === this._localOwner && tank.playerNumber !== NO_PLAYER) this.observeOwnKills(entity, tank.kills);
            this.observe(tank, position.x, position.y, look, ownerId);
            look.flashRemainingMs = Math.max(NO_TIME, look.flashRemainingMs - this._elapsedMs);
        });
    }

    private observe(tank: Readonly<Tank>, x: number, y: number, look: TankLook, ownerId: number): void {
        const alive = isAlive(tank), feel = this._config.feel;
        if (alive && look.sighting !== TankSighting.Alive) {
            if (look.sighting === TankSighting.Destroyed) this._sounds.playAt(this.world, this._config.sounds.respawn, x, y);
            look.sighting = TankSighting.Alive;
            look.flashRemainingMs = NO_TIME;
            return;
        }
        if (alive || look.sighting === TankSighting.Destroyed) return;
        const seenAlive = look.sighting === TankSighting.Alive;
        look.sighting = TankSighting.Destroyed;
        if (!seenAlive) return;
        look.flashRemainingMs = feel.hitFlashMs + this._elapsedMs;
        const effects = this._config.effects;
        this._effects.spawnBursts(this.world, this._buffer, effects.randomSeed, effects.tankExplosion, x, y);
        this._sounds.playAt(this.world, this._config.sounds.tankExplosion, x, y);
        if (ownerId !== this._localOwner || tank.playerNumber === NO_PLAYER) return;
        this.world.resources.get(CameraShake).start(feel.ownDeathShake);
        rumbleEveryPad(this.world, feel.ownDeathRumble);
    }

    private observeOwnKills(entity: Entity, kills: number): void {
        const scored = entity === this._ownTank && kills > this._ownKills;
        if (entity !== this._ownTank || kills > this._ownKills || kills === NO_KILLS) this._ownKills = kills;
        this._ownTank = entity;
        if (scored) rumbleEveryPad(this.world, this._config.feel.killRumble);
    }
}

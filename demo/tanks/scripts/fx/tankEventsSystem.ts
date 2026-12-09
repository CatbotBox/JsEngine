import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import {isAlive, NO_PLAYER, Tank} from "../components";
import {TankLook, TankSighting} from "../look/lookComponents";
import {CameraShake} from "./cameraShake";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {TanksEffects} from "./effects";

const NO_TIME = 0;
const TANK_ROWS = {read: {tank: Tank, position: LocalPosition}, write: {look: TankLook}, optional: {owner: GhostOwner}};

export class TankEventsSystem extends System {
    private _tanks = this.createEntityQuery([Tank, TankLook, LocalPosition]);
    private _config!: TanksConfig;
    private _buffer!: EntityCommandBuffer;
    private _effects!: TanksEffects;
    private _sounds!: TankSoundPlayer;
    private _localOwner = NO_GHOST_OWNER;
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
        this._tanks.stream(TANK_ROWS).consume(({tank, position, look, owner}) => {
            this.observe(tank, position.x, position.y, look, owner?.connectionId ?? NO_GHOST_OWNER);
            look.flashRemainingMs = Math.max(NO_TIME, look.flashRemainingMs - this._elapsedMs);
            look.blinkRemainingMs = Math.max(NO_TIME, look.blinkRemainingMs - this._elapsedMs);
        });
    }

    private observe(tank: Readonly<Tank>, x: number, y: number, look: TankLook, ownerId: number): void {
        const alive = isAlive(tank), feel = this._config.feel;
        if (alive && look.sighting !== TankSighting.Alive) {
            if (look.sighting === TankSighting.Destroyed) this._sounds.playAt(this.world, this._config.sounds.respawn, x, y);
            look.sighting = TankSighting.Alive;
            look.blinkRemainingMs = feel.spawnBlinkMs + this._elapsedMs;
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
        if (ownerId === this._localOwner && tank.playerNumber !== NO_PLAYER) this.world.resources.get(CameraShake).start(feel.ownDeathShake);
    }
}

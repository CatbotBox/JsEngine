import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ClientGhosts, GhostOwner, InterpolatedGhost, localGhostOwnerOf, NO_GHOST_OWNER, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import type {TankSound} from "../../generated/config";
import {hasPowerUpAt, isAlive, NO_PLAYER, POWER_UP_OVER, Tank} from "../components";
import {TankLook, UNSEEN_STATUS} from "../look/lookComponents";
import {LookSystem} from "../look/lookSystem";
import {TankSoundPlayer} from "../audio/tankSoundPlayer";
import {tankKindAt} from "../tankKinds";
import {TankEventsSystem} from "./tankEventsSystem";
import {TankJuiceSystem} from "./tankJuiceSystem";

const NO_TICK = 0;
const TANK_ROWS = {read: {tank: Tank, position: LocalPosition}, write: {look: TankLook}, optional: {owner: GhostOwner, interpolated: InterpolatedGhost}};

export class TankStatusEventsSystem extends System {
    private _tanks = this.createEntityQuery([Tank, TankLook, LocalPosition]);
    private _config!: TanksConfig;
    private _sounds!: TankSoundPlayer;
    private _localOwner = NO_GHOST_OWNER;
    private _predictedTick = NO_TICK;
    private _interpolatedTick = NO_TICK;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankEventsSystem, TankJuiceSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [LookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._tanks);
        this._sounds = this.world.resources.getOrCreate(TankSoundPlayer);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        this._config = resources.get(TanksConfig);
        this._localOwner = localGhostOwnerOf(this.world);
        this._predictedTick = resources.getOrCreate(PredictionTick).tick;
        this._interpolatedTick = resources.tryGet(ClientGhosts)?.clockTick ?? this._predictedTick;
        this._tanks.stream(TANK_ROWS).consume(({tank, position, look, owner, interpolated}) => {
            const own = (owner?.connectionId ?? NO_GHOST_OWNER) === this._localOwner && tank.playerNumber !== NO_PLAYER;
            this.observe(tank, position.x, position.y, look, own, interpolated === undefined ? this._predictedTick : this._interpolatedTick);
        });
    }

    private observe(tank: Readonly<Tank>, x: number, y: number, look: TankLook, own: boolean, shownTick: number): void {
        const poweredUp = hasPowerUpAt(tank, shownTick);
        if (look.shownHitPoints !== UNSEEN_STATUS && isAlive(tank)) this.compare(tank, x, y, look, own, poweredUp);
        look.shownHitPoints = tank.hitPoints;
        look.shownPowerUpUntilTick = tank.powerUpUntilTick;
        look.showedPowerUp = poweredUp;
    }

    private compare(tank: Readonly<Tank>, x: number, y: number, look: TankLook, own: boolean, poweredUp: boolean): void {
        const config = this._config, powerUps = config.powerUps;
        if (tank.hitPoints < look.shownHitPoints) {
            look.flashRemainingMs = config.feel.hitFlashMs;
            this.playAt(tankKindAt(config, tank.kind).hitSound, x, y);
        }
        const untilTickChanged = tank.powerUpUntilTick !== look.shownPowerUpUntilTick;
        if (poweredUp && untilTickChanged) {
            this.playAt(powerUps.pickupSound, x, y);
            return;
        }
        if (!look.showedPowerUp || poweredUp) return;
        const shieldBroke = untilTickChanged && tank.powerUpUntilTick === POWER_UP_OVER;
        if (shieldBroke) look.flashRemainingMs = config.feel.hitFlashMs;
        if (shieldBroke || own) this.playAt(powerUps.expireSound, x, y);
    }

    private playAt(sound: TankSound, x: number, y: number): void {
        if (sound.clip !== undefined) this._sounds.playAt(this.world, sound, x, y);
    }
}

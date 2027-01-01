import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ClientGhosts, GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {TanksConfig} from "../../generated/resources";
import {PICKUP_FRAMES} from "../art/propArt";
import {fineArtOf} from "../art/tanksArt";
import {powerUpKindAt} from "../powerUps/powerUps";
import {NO_PICKUP, NO_PLAYER, Pickup, Tank} from "../components";

const SHOWN = 1;
const HIDDEN = 0;
const NO_TIME = 0;
const BLINK_PHASES = 2;
const DIM_PHASE = 0;
const PULSE_FRAME_MS = 110;
const PICKUP_ROWS = {read: {pickup: Pickup}, write: {sprite: Sprite}};
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner}};

export class PickupLookSystem extends System {
    private _pickups = this.createEntityQuery([Pickup, Sprite]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private _config!: TanksConfig;
    private _ownLastPickupSerial = NO_PICKUP;
    private _localOwner = NO_GHOST_OWNER;
    private _shownTick = NO_TIME;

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
        this.requireAnyForUpdate(this._pickups);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        this._config = resources.get(TanksConfig);
        this._localOwner = localGhostOwnerOf(this.world);
        this._ownLastPickupSerial = NO_PICKUP;
        this._tanks.stream(OWN_ROWS).consume(({tank, owner}) => {
            if (owner.connectionId === this._localOwner && tank.playerNumber !== NO_PLAYER) this._ownLastPickupSerial = tank.lastPickupSerial;
        });
        this._shownTick = resources.tryGet(ClientGhosts)?.clockTick ?? resources.getOrCreate(PredictionTick).tick;
        const art = fineArtOf(this.world), frame = Math.floor(this._shownTick * this.world.loopTiming.tickDeltaMs / PULSE_FRAME_MS) % PICKUP_FRAMES;
        this._pickups.stream(PICKUP_ROWS).consume(({pickup, sprite}) => {
            const opacity = this.opacityOf(pickup), image = art === undefined ? sprite.image : art.pickup(pickup.kind, powerUpKindAt(this._config, pickup.kind).tint, frame);
            if (sprite.opacity === opacity && sprite.image === image) return Unchanged;
            sprite.image = image;
            sprite.opacity = opacity;
            return undefined;
        });
    }

    private opacityOf(pickup: Readonly<Pickup>): number {
        if (pickup.serial !== NO_PICKUP && pickup.serial === this._ownLastPickupSerial) return HIDDEN;
        const powerUps = this._config.powerUps, leftMs = (pickup.expiryTick - this._shownTick) * this.world.loopTiming.tickDeltaMs;
        if (leftMs <= NO_TIME) return HIDDEN;
        if (leftMs > powerUps.expireBlinkMs) return SHOWN;
        return Math.floor(leftMs / powerUps.blinkPeriodMs) % BLINK_PHASES === DIM_PHASE ? this._config.feel.blinkOpacity : SHOWN;
    }
}

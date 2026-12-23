import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {rumbleEveryPad} from "@jsengine/engine/input";
import {shakeCamera} from "@jsengine/engine/cameraControllers/2d";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NetworkClient, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {UNSEEN_COUNT} from "../componentConventions";
import {Ship} from "../player/shipComponents";
import {SwarmConfig} from "../../generated/config";
import {spawnShipHit, spawnShockwave} from "../combat/combatEffects";
import {shipLoadoutOf} from "../augments/shipLoadouts";
import {isConnectedClient} from "../session";
import {playBombSound} from "../audio/sounds";
import {ShipLookSystem} from "../player/shipLookSystem";
import {EnemyLookSystem} from "./enemyLookSystem";

const SHIP_ROWS = {read: {position: LocalPosition}, write: {ship: Ship}, optional: {owner: GhostOwner}};

export class ShipEventEffectsSystem extends System {
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _localOwner = NO_GHOST_OWNER;
    private _buffer!: EntityCommandBuffer;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipLookSystem, EnemyLookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._ships);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        this._localOwner = localGhostOwnerOf(this.world);
        this._buffer = commandBufferOf(this.world);
        this._ships.stream(SHIP_ROWS).consume(({position, ship, owner}) => {
            const bombed = ship.bombsDropped > ship.shownBombsDropped && ship.shownBombsDropped !== UNSEEN_COUNT;
            const hit = ship.hitsTaken > ship.shownHitsTaken && ship.shownHitsTaken !== UNSEEN_COUNT;
            if (ship.shownBombsDropped === ship.bombsDropped && ship.shownHitsTaken === ship.hitsTaken) return Unchanged;
            ship.shownBombsDropped = ship.bombsDropped;
            ship.shownHitsTaken = ship.hitsTaken;
            if (bombed) this.presentBomb(position.x, position.y, ship.model);
            if (hit) this.presentHit(position.x, position.y, (owner?.connectionId ?? NO_GHOST_OWNER) === this._localOwner);
            return undefined;
        });
    }

    private presentBomb(x: number, y: number, model: number): void {
        const config = this.world.resources.get(SwarmConfig);
        shakeCamera(this.world, config.feel.shake.bomb);
        playBombSound(this.world);
        rumbleEveryPad(this.world, config.bombRumble);
        spawnShockwave(this._buffer, this.world, x, y, shipLoadoutOf(this.world, model).bombRadiusUnits);
    }

    private presentHit(x: number, y: number, isLocalShip: boolean): void {
        const config = this.world.resources.get(SwarmConfig);
        if (isLocalShip) rumbleEveryPad(this.world, config.shipHitRumble);
        shakeCamera(this.world, config.feel.shake.lifeLost);
        spawnShipHit(this._buffer, this.world, x, y);
    }
}

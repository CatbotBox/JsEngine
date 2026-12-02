import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NetworkClient, NetworkId, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Enemy, HIDDEN_OPACITY, Ship, UNSEEN_COUNT} from "./components";
import {SwarmConfig} from "../generated/config";
import {spawnExplosionAt, spawnShockwave, spawnSparks} from "./combat";
import {isConnectedClient} from "./session";
import {playBombSound, playHitSounds} from "./sounds";
import {rumbleOnBomb, rumbleOnShipHit} from "./rumble";
import {ShipLookSystem} from "./ship";

const NO_HITS = 0;
const ENEMY_ROWS = {read: {position: LocalPosition}, write: {enemy: Enemy, sprite: Sprite}};
const SHIP_ROWS = {read: {position: LocalPosition}, write: {ship: Ship}, optional: {owner: GhostOwner}};

export class EnemyLookSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, Sprite, LocalPosition, NetworkId]);
    private _hits = NO_HITS;
    private _buffer!: EntityCommandBuffer;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipLookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._enemies);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        this._hits = NO_HITS;
        this._buffer = commandBufferOf(this.world);
        this._enemies.stream(ENEMY_ROWS).consume(({position, enemy, sprite}) => {
            const hitPoints = enemy.hitPoints, shown = enemy.shownHitPoints;
            if (hitPoints === shown) return Unchanged;
            enemy.shownHitPoints = hitPoints;
            if (shown === UNSEEN_COUNT) {
                if (hitPoints <= 0) sprite.opacity = HIDDEN_OPACITY;
                return undefined;
            }
            if (hitPoints >= shown) return undefined;
            this._hits++;
            if (hitPoints > 0) {
                sprite.tint = enemy.woundedTint;
                return undefined;
            }
            sprite.opacity = HIDDEN_OPACITY;
            spawnExplosionAt(this._buffer, this.world, position.x, position.y);
            return undefined;
        });
        playHitSounds(this.world, this._hits);
    }
}

export class ShipEventEffectsSystem extends System {
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _localOwner = NO_GHOST_OWNER;
    private _buffer!: EntityCommandBuffer;
    private _config!: SwarmConfig;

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
        this._config = this.world.resources.get(SwarmConfig);
        this._ships.stream(SHIP_ROWS).consume(({position, ship, owner}) => {
            const bombed = ship.bombsDropped > ship.shownBombsDropped && ship.shownBombsDropped !== UNSEEN_COUNT;
            const hit = ship.hitsTaken > ship.shownHitsTaken && ship.shownHitsTaken !== UNSEEN_COUNT;
            if (ship.shownBombsDropped === ship.bombsDropped && ship.shownHitsTaken === ship.hitsTaken) return Unchanged;
            ship.shownBombsDropped = ship.bombsDropped;
            ship.shownHitsTaken = ship.hitsTaken;
            if (bombed) this.presentBomb(position.x, position.y);
            if (hit) this.presentHit(position.x, position.y, (owner?.connectionId ?? NO_GHOST_OWNER) === this._localOwner);
            return undefined;
        });
    }

    private presentBomb(x: number, y: number): void {
        playBombSound(this.world);
        rumbleOnBomb(this.world);
        spawnShockwave(this._buffer, this.world, x, y);
    }

    private presentHit(x: number, y: number, isLocalShip: boolean): void {
        const sparks = this._config.sparks;
        if (isLocalShip) rumbleOnShipHit(this.world);
        spawnSparks(this._buffer, this.world, sparks, x, y, sparks.lifeLostCount, sparks.lifeLostReachUnits);
    }
}

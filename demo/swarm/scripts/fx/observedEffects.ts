import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NetworkClient, NetworkId, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Enemy, HIDDEN_OPACITY, Ship, UNSEEN_COUNT} from "../components";
import {SwarmConfig, SwarmState} from "../../generated/config";
import {spawnExplosionAt, spawnShipHit, spawnShockwave} from "../combat/combat";
import {shipLoadoutOf} from "../augments/augments";
import {isConnectedClient} from "../session";
import {playBombSound, playHitSounds} from "../audio/sounds";
import {rumbleOnBomb, rumbleOnShipHit} from "./rumble";
import {ShipLookSystem} from "../player/ship";
import {comboMultiplierOf, HitFlashes, presentKillPopup, startShake} from "./feel";

const NO_HITS = 0;
const ENEMY_ROWS = {read: {position: LocalPosition}, write: {enemy: Enemy, sprite: Sprite}};
const ENEMY_ENTITY_ROWS = {includeEntity: true} as const;
const SHIP_ROWS = {read: {position: LocalPosition}, write: {ship: Ship}, optional: {owner: GhostOwner}};

export class EnemyLookSystem extends System {
    private _enemies = this.createEntityQuery([Enemy, Sprite, LocalPosition, NetworkId]);
    private _hits = NO_HITS;
    private _buffer!: EntityCommandBuffer;
    private _flashes!: HitFlashes;
    private _flashMs = 0;
    private _multiplier = 0;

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
        const feel = this.world.resources.get(SwarmConfig).feel;
        this._flashes = this.world.resources.getOrCreate(HitFlashes);
        this._flashMs = feel.hitFlashMs;
        this._multiplier = comboMultiplierOf(this.world.resources.get(SwarmState).combo, feel.combo);
        this._enemies.stream(ENEMY_ROWS, ENEMY_ENTITY_ROWS).consume(({entity, position, enemy, sprite}) => {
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
                this._flashes.flash(entity, sprite, this._flashMs);
                return undefined;
            }
            sprite.opacity = HIDDEN_OPACITY;
            spawnExplosionAt(this._buffer, this.world, position.x, position.y);
            presentKillPopup(this.world, enemy, this._multiplier, position.x, position.y);
            return undefined;
        });
        playHitSounds(this.world, this._hits);
    }
}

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
        startShake(this.world.resources.get(SwarmState), this.world.resources.get(SwarmConfig).feel.shake.bomb);
        playBombSound(this.world);
        rumbleOnBomb(this.world);
        spawnShockwave(this._buffer, this.world, x, y, shipLoadoutOf(this.world, model).bombRadiusUnits);
    }

    private presentHit(x: number, y: number, isLocalShip: boolean): void {
        if (isLocalShip) rumbleOnShipHit(this.world);
        startShake(this.world.resources.get(SwarmState), this.world.resources.get(SwarmConfig).feel.shake.lifeLost);
        spawnShipHit(this._buffer, this.world, x, y);
    }
}

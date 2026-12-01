import {System} from "@jsengine/engine/core";
import type {Component, EntityCommandBuffer} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {SPRITE_PIXELS_PER_SCREEN_UNIT_X, SPRITE_PIXELS_PER_SCREEN_UNIT_Y} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {axis, swarmActionsOf} from "./actions";
import type {SwarmActions} from "./actions";
import {Bullet, Explosive, FollowsShip, Homing, Needle, Ricochet, Ship} from "./components";
import {spawnEffect} from "./effects";
import {SHIP_PRIORITY, WEAPON_PRIORITY} from "./frameOrder";
import {ShipLoadout, SwarmPhase, SwarmState} from "./resources";
import {
    commandBufferOf,
    HALF,
    HIDDEN_OPACITY,
    NO_EXTENT,
    randomOf,
    requirePrefab,
    simulationStepMs,
    SwarmArena,
    VISIBLE_OPACITY,
    WIDTH_UNITS_PER_SCREEN_UNIT_Y,
} from "./simulation";
import {MS_PER_SECOND, SwarmConfig} from "./config";
import type {MagazineConfig, ShipConfig, WeaponConfig} from "./config";

const BLINK_PHASES = 2;
const HALF_TURN_RAD = Math.PI;
const ONE_SHOT = 1;
const NO_JITTER_RAD = 0;

function shipFlies(phase: SwarmPhase): boolean {
    return phase === SwarmPhase.Playing || phase === SwarmPhase.Choosing;
}

export class ShipSystem extends System {
    private _ship = this.createEntityQuery([Ship, LocalPosition, Sprite]);
    private _followers = this.createEntityQuery([FollowsShip, LocalPosition]);
    private _actions!: SwarmActions;

    override priority(): number {
        return SHIP_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._ship);
        this.world.resources.getOrCreate(ShipLoadout);
        this._actions = swarmActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        const ship = this.world.resources.get(SwarmConfig).ship;
        if (shipFlies(state.phase)) {
            const stepMs = simulationStepMs(this.world);
            state.invulnerableRemainingMs = Math.max(0, state.invulnerableRemainingMs - stepMs);
            this.steer(state, this.world.resources.get(ShipLoadout).moveSpeedUnitsPerSecond, this.world.resources.get(Input), stepMs);
        }
        const x = state.shipX, y = state.shipY, opacity = this.opacityOf(state, ship);
        this._ship.stream({write: {position: LocalPosition, sprite: Sprite}}).consume(({position, sprite}) => {
            position.x = x;
            position.y = y;
            sprite.opacity = opacity;
        });
        if (this._followers.enabledEntityCount() === 0) return;
        this._followers.stream({write: {position: LocalPosition}}).consume(({position}) => {
            position.x = x;
            position.y = y;
        });
    }

    private steer(state: SwarmState, speedUnitsPerSecond: number, input: Input, stepMs: number): void {
        const right = axis(input, this._actions.MoveRight, this._actions.MoveLeft);
        const down = axis(input, this._actions.MoveDown, this._actions.MoveUp);
        if (right !== 0 || down !== 0) {
            const distance = speedUnitsPerSecond * stepMs / MS_PER_SECOND / Math.hypot(right, down);
            state.shipX += right * distance;
            state.shipY += down * distance / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
        }
        const arena = this.world.resources.get(SwarmArena);
        const image = this._ship.tryGetSingleton({sprite: Sprite})?.sprite.image;
        const halfWidth = (image?.sizeX ?? NO_EXTENT) / SPRITE_PIXELS_PER_SCREEN_UNIT_X * HALF;
        const halfHeight = (image?.sizeY ?? NO_EXTENT) / SPRITE_PIXELS_PER_SCREEN_UNIT_Y * HALF;
        const limitX = Math.max(0, arena.halfWidthUnits - halfWidth);
        const limitY = Math.max(0, arena.halfHeightUnits - halfHeight);
        state.shipX = Math.min(limitX, Math.max(-limitX, state.shipX));
        state.shipY = Math.min(limitY, Math.max(-limitY, state.shipY));
    }

    private opacityOf(state: SwarmState, ship: ShipConfig): number {
        if (!shipFlies(state.phase)) return HIDDEN_OPACITY;
        if (state.invulnerableRemainingMs <= 0) return VISIBLE_OPACITY;
        return Math.floor(state.invulnerableRemainingMs / ship.blinkIntervalMs) % BLINK_PHASES === 0 ? VISIBLE_OPACITY : HIDDEN_OPACITY;
    }
}

function fireRateOf(state: SwarmState, loadout: ShipLoadout, magazine: MagazineConfig): number {
    if (loadout.magazineCapacity <= 0) return loadout.fireRateShotsPerSecond;
    const multiplier = state.magazineShots >= ONE_SHOT ? magazine.loadedFireRateMultiplier : magazine.emptyFireRateMultiplier;
    return loadout.fireRateShotsPerSecond * multiplier;
}

function bulletPrefabOf(weapon: WeaponConfig, loadout: ShipLoadout): PrefabAsset {
    if (loadout.needleStacks > 0) return requirePrefab(weapon.needleBullet, "weapon.needleBullet");
    if (loadout.firesHeavyBullets) return requirePrefab(weapon.heavyBullet, "weapon.heavyBullet");
    return requirePrefab(weapon.bullet, "weapon.bullet");
}

function bulletBehavioursOf(loadout: ShipLoadout, weapon: WeaponConfig): Component[] {
    const behaviours: Component[] = [];
    if (loadout.ricochetBounces > 0) {
        const ricochet = new Ricochet();
        ricochet.remainingBounces = loadout.ricochetBounces;
        behaviours.push(ricochet);
    }
    if (loadout.homingTurnRadPerSecond > 0) {
        const homing = new Homing();
        homing.turnRadPerSecond = loadout.homingTurnRadPerSecond;
        homing.searchRadiusUnits = weapon.homingSearchRadiusUnits;
        behaviours.push(homing);
    }
    if (loadout.explosionRadiusUnits > 0) {
        const explosive = new Explosive();
        explosive.radiusUnits = loadout.explosionRadiusUnits;
        explosive.damage = weapon.explosionDamage;
        behaviours.push(explosive);
    }
    if (loadout.needleStacks > 0) {
        const needle = new Needle();
        needle.damageLossPerHit = weapon.needleDamageLossPerHit;
        behaviours.push(needle);
    }
    return behaviours;
}

export class ShipWeaponSystem extends System {
    private _actions!: SwarmActions;

    override priority(): number {
        return WEAPON_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.world.resources.getOrCreate(ShipLoadout);
        this._actions = swarmActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        if (state.phase !== SwarmPhase.Playing) return;
        const input = this.world.resources.get(Input);
        let right = axis(input, this._actions.FireRight, this._actions.FireLeft);
        let down = axis(input, this._actions.FireDown, this._actions.FireUp);
        if (input.actionHeld(this._actions.FireAtPointer)) {
            const arena = this.world.resources.get(SwarmArena);
            right = input.pointerX - arena.halfWidthUnits - state.shipX;
            down = (input.pointerY - arena.halfHeightUnits - state.shipY) * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
        }
        const weapon = this.world.resources.get(SwarmConfig).weapon;
        const loadout = this.world.resources.get(ShipLoadout);
        const stepMs = simulationStepMs(this.world);
        state.fireCooldownMs -= stepMs;
        if (right === 0 && down === 0) {
            state.fireCooldownMs = Math.max(0, state.fireCooldownMs);
            this.refillMagazine(state, loadout, weapon.magazine, stepMs);
            return;
        }
        if (state.fireCooldownMs > 0) return;
        // Carry the overshoot into the next interval so the fire rate does not depend on frame timing.
        state.fireCooldownMs = Math.max(0, state.fireCooldownMs + MS_PER_SECOND / fireRateOf(state, loadout, weapon.magazine));
        if (state.magazineShots >= ONE_SHOT) state.magazineShots -= ONE_SHOT;

        const aimRad = Math.atan2(down, right);
        const buffer = commandBufferOf(this.world);
        const bullet = bulletPrefabOf(weapon, loadout);
        this.fireFan(buffer, bullet, state, loadout, weapon, aimRad, loadout.bulletsPerShot);
        if (loadout.rearShots <= 0) return;
        const rearRad = aimRad + HALF_TURN_RAD;
        this.fireFan(buffer, bullet, state, loadout, weapon, rearRad, loadout.rearShots);
        const offset = this.world.resources.get(SwarmConfig).effects.rearMuzzleOffsetUnits;
        spawnEffect(buffer, this.world, "rearMuzzle", state.shipX + Math.cos(rearRad) * offset, state.shipY + Math.sin(rearRad) * offset / WIDTH_UNITS_PER_SCREEN_UNIT_Y);
    }

    private refillMagazine(state: SwarmState, loadout: ShipLoadout, magazine: MagazineConfig, stepMs: number): void {
        const capacity = loadout.magazineCapacity;
        if (state.magazineShots >= capacity) return;
        state.magazineShots = Math.min(capacity, state.magazineShots + magazine.refillShotsPerSecond * stepMs / MS_PER_SECOND);
        if (state.magazineShots >= capacity) spawnEffect(commandBufferOf(this.world), this.world, "magazineFull", state.shipX, state.shipY);
    }

    private fireFan(buffer: EntityCommandBuffer, prefab: PrefabAsset, state: SwarmState, loadout: ShipLoadout, weapon: WeaponConfig, centerRad: number, count: number): void {
        const spawner = this.world.resources.get(PrefabSpawner);
        const jitterRad = loadout.aimJitterRad;
        for (let shot = 0; shot < count; shot++) {
            const jitter = jitterRad > NO_JITTER_RAD ? randomOf(this.world).between(-jitterRad, jitterRad) : NO_JITTER_RAD;
            const angle = centerRad + (shot - (count - ONE_SHOT) * HALF) * loadout.fanSpacingRad + jitter;
            const spawned = spawner.spawn(buffer, prefab);
            const velocity = spawned.rootComponent(Velocity);
            velocity.xUnitsPerSecond = Math.cos(angle) * loadout.bulletSpeedUnitsPerSecond;
            velocity.yUnitsPerSecond = Math.sin(angle) * loadout.bulletSpeedUnitsPerSecond / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
            spawned.rootComponent(Bullet).remainingDamage = loadout.bulletDamage;
            const lifetime = spawned.rootComponent(Lifetime);
            lifetime.durationMs = loadout.bulletLifetimeMs;
            lifetime.remainingMs = loadout.bulletLifetimeMs;
            const position = spawned.rootComponent(LocalPosition);
            position.x = state.shipX;
            position.y = state.shipY;
            const behaviours = bulletBehavioursOf(loadout, weapon);
            if (behaviours.length > 0) buffer.addComponents(spawned.root, behaviours);
        }
    }
}

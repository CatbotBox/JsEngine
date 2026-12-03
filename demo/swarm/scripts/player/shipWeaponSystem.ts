import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, actionInputHeld, GhostOwner, InterpolatedGhost, NO_GHOST_OWNER, PredictedMotionSystem, PredictedSimulationGroup, PredictionTick, spawnGhost} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {HALF, MS_PER_SECOND} from "@jsengine/engine/math";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {Bullet} from "../combat/combatComponents";
import {NETWORK_POSITION_STEP_UNITS, NETWORK_SHOT_STEP, NETWORK_TIMER_STEP_MS, Ship, ShipCommand} from "./shipComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {WeaponConfig} from "../../generated/config";
import {isConnectedClient, isNetworked, presentsPredictedEffects, simulationStepMs, snappedTo} from "../session";
import {playShootSound} from "../audio/sounds";
import {shipLoadoutOf} from "../augments/shipLoadouts";
import type {ShipLoadout} from "../augments/shipLoadout";
import {spawnEffectAt, spawnShipEffect} from "../fx/effects";
import {ShipSystem} from "./shipSystem";
import {bulletBehavioursOf, bulletPrefabOf, fireRateOf, shotUnitOf} from "./bulletShots";

const NO_AIM = 0;
const ONE_SHOT = 1;
const HALF_TURN_RAD = Math.PI;
const NO_JITTER_RAD = 0;
const FIRST_SHOT_ORDINAL = 0;
const JITTER_SPREAD = 2;
const REAR_MUZZLE_FIELD = "SwarmConfig.effects.rearMuzzle";
const MAGAZINE_FULL_FIELD = "SwarmConfig.effects.magazineFull";
const WEAPON_ROWS = {read: {input: ActionInput, command: ShipCommand}, write: {ship: Ship}, optional: {owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class ShipWeaponSystem extends System {
    private _ships = this.createEntityQuery([Ship, ActionInput, ShipCommand], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _snapsToNetworkSteps = false;
    private _presentsEffects = false;
    private _carriesBehaviours = false;
    private _stepMs = 0;
    private _tick = 0;
    private _config!: SwarmConfig;
    private _weapon!: WeaponConfig;
    private _loadout!: ShipLoadout;
    private _buffer!: EntityCommandBuffer;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedMotionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._ships);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        if (resources.get(SwarmState).phase !== SwarmPhase.Playing) return;
        this._stepMs = simulationStepMs(this.world);
        this._snapsToNetworkSteps = isNetworked(this.world);
        this._presentsEffects = presentsPredictedEffects(this.world);
        this._carriesBehaviours = !isConnectedClient(this.world);
        this._tick = isConnectedClient(this.world) ? resources.getOrCreate(PredictionTick).tick : this.world.time.tickCount;
        this._config = resources.get(SwarmConfig);
        this._weapon = this._config.weapon;
        this._buffer = commandBufferOf(this.world);
        this._ships.stream(WEAPON_ROWS, WITH_ENTITIES).consume(({entity, input, command, ship, owner}) => {
            this._loadout = shipLoadoutOf(this.world, ship.model);
            this.updateCooldown(input, command.aimXUnits, command.aimYUnits, ship, entity, owner?.connectionId ?? NO_GHOST_OWNER);
            if (!this._snapsToNetworkSteps) return;
            ship.fireCooldownMs = snappedTo(ship.fireCooldownMs, NETWORK_TIMER_STEP_MS);
            ship.magazineShots = snappedTo(ship.magazineShots, NETWORK_SHOT_STEP);
        });
    }

    private updateCooldown(input: ReadonlyActionInput, aimXUnits: number, aimYUnits: number, ship: Ship, entity: Entity, ownerId: number): void {
        const actions = this._actions;
        const aiming = actionInputHeld(input, actions.fireRight) || actionInputHeld(input, actions.fireLeft)
            || actionInputHeld(input, actions.fireDown) || actionInputHeld(input, actions.fireUp);
        let right = aiming ? actionInputAxis(input, actions.fireRight, actions.fireLeft) : NO_AIM;
        let down = aiming ? actionInputAxis(input, actions.fireDown, actions.fireUp) : NO_AIM;
        if (actionInputHeld(input, actions.fireAtPointer)) {
            right = aimXUnits - ship.xUnits;
            down = aimYUnits - ship.yUnits;
        }
        ship.fireCooldownMs -= this._stepMs;
        if (right === 0 && down === 0) {
            ship.fireCooldownMs = Math.max(0, ship.fireCooldownMs);
            this.refillMagazine(ship, entity);
            return;
        }
        if (ship.fireCooldownMs > 0) return;
        const loadout = this._loadout, weapon = this._weapon;
        const overshootMs = ship.fireCooldownMs;
        const shotIntervalMs = MS_PER_SECOND / fireRateOf(ship, loadout, weapon.magazine);
        ship.fireCooldownMs = Math.max(0, shotIntervalMs + overshootMs);
        if (ship.magazineShots >= ONE_SHOT) ship.magazineShots -= ONE_SHOT;
        const prefab = bulletPrefabOf(weapon, loadout);
        const aimRad = Math.atan2(down, right);
        this.fireFan(prefab, ship, ownerId, aimRad, loadout.bulletsPerShot, FIRST_SHOT_ORDINAL);
        if (loadout.rearShots > 0) this.fireRear(prefab, ship, ownerId, aimRad + HALF_TURN_RAD);
        if (this._presentsEffects) playShootSound(this.world);
    }

    private fireRear(prefab: PrefabAsset, ship: Ship, ownerId: number, rearRad: number): void {
        const loadout = this._loadout, effects = this._config.effects;
        this.fireFan(prefab, ship, ownerId, rearRad, loadout.rearShots, loadout.bulletsPerShot);
        if (!this._presentsEffects) return;
        const offset = effects.rearMuzzleOffsetUnits;
        spawnEffectAt(this._buffer, this.world, effects.rearMuzzle, REAR_MUZZLE_FIELD, ship.xUnits + Math.cos(rearRad) * offset, ship.yUnits + Math.sin(rearRad) * offset);
    }

    private refillMagazine(ship: Ship, entity: Entity): void {
        const capacity = this._loadout.magazineCapacity;
        if (ship.magazineShots >= capacity) return;
        let shots = Math.min(capacity, ship.magazineShots + this._weapon.magazine.refillShotsPerSecond * this._stepMs / MS_PER_SECOND);
        if (this._snapsToNetworkSteps) shots = snappedTo(shots, NETWORK_SHOT_STEP);
        ship.magazineShots = shots;
        if (shots < capacity || !this._presentsEffects) return;
        spawnShipEffect(this._buffer, this.world, this._config.effects.magazineFull, MAGAZINE_FULL_FIELD, entity, ship.xUnits, ship.yUnits);
    }

    private fireFan(prefab: PrefabAsset, ship: Ship, ownerId: number, centerRad: number, count: number, firstOrdinal: number): void {
        const loadout = this._loadout, speed = loadout.bulletSpeedUnitsPerSecond;
        for (let shot = 0; shot < count; shot++) {
            const angle = centerRad + (shot - (count - ONE_SHOT) * HALF) * loadout.fanSpacingRad + this.jitterRadOf(ownerId, firstOrdinal + shot);
            this.spawnBullet(prefab, ship, ownerId, Math.cos(angle) * speed, Math.sin(angle) * speed);
        }
    }

    private jitterRadOf(ownerId: number, ordinal: number): number {
        const jitterRad = this._loadout.aimJitterRad;
        if (jitterRad <= NO_JITTER_RAD) return NO_JITTER_RAD;
        return (shotUnitOf(this._tick, ownerId, ordinal) * JITTER_SPREAD - ONE_SHOT) * jitterRad;
    }

    private spawnBullet(prefab: PrefabAsset, ship: Ship, ownerId: number, xSpeed: number, ySpeed: number): void {
        const bullet = spawnGhost(this.world, this._buffer, prefab);
        if (bullet === undefined) return;
        const loadout = this._loadout;
        const xUnitsPerSecond = this.bulletSpeedOf(xSpeed), yUnitsPerSecond = this.bulletSpeedOf(ySpeed);
        const velocity = bullet.rootComponent(Velocity);
        velocity.xUnitsPerSecond = xUnitsPerSecond;
        velocity.yUnitsPerSecond = yUnitsPerSecond;
        const shot = bullet.rootComponent(Bullet);
        shot.xUnitsPerSecond = xUnitsPerSecond;
        shot.yUnitsPerSecond = yUnitsPerSecond;
        shot.remainingDamage = loadout.bulletDamage;
        const lifetime = bullet.rootComponent(Lifetime);
        lifetime.durationMs = loadout.bulletLifetimeMs;
        lifetime.remainingMs = loadout.bulletLifetimeMs;
        const position = bullet.rootComponent(LocalPosition);
        position.x = ship.xUnits;
        position.y = ship.yUnits;
        bullet.rootComponent(GhostOwner).connectionId = ownerId;
        if (!this._carriesBehaviours) return;
        const behaviours = bulletBehavioursOf(loadout, this._weapon);
        if (behaviours.length > 0) this._buffer.addComponents(bullet.root, behaviours);
    }

    private bulletSpeedOf(unitsPerSecond: number): number {
        if (!this._snapsToNetworkSteps) return unitsPerSecond;
        const stepSeconds = this._stepMs / MS_PER_SECOND;
        return snappedTo(unitsPerSecond * stepSeconds, NETWORK_POSITION_STEP_UNITS) / stepSeconds;
    }
}

import {BeforeTranslationSystemGroup, commandBufferOf, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Component, Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {
    ActionInput,
    actionInputAxis,
    actionInputHeld,
    GhostOwner,
    InterpolatedGhost,
    localGhostOwnerOf,
    NO_GHOST_OWNER,
    PredictedGhost,
    PredictedMotionSystem,
    PredictedSimulationGroup,
    PredictionTick,
    spawnGhost,
} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {pointerWorldPositionInto} from "@jsengine/engine/rendering";
import type {WorldPosition} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Lifetime, Velocity} from "@jsengine/engine/motion";
import {HALF, MS_PER_SECOND} from "@jsengine/engine/math";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {Bullet, Explosive, HIDDEN_OPACITY, Homing, Needle, NETWORK_POSITION_STEP_UNITS, NETWORK_SHOT_STEP, NETWORK_TIMER_STEP_MS, NO_AUGMENT_CHOICE, NO_RUN_OPTION_CHOICE, Ricochet, Ship, ShipCommand, SwarmPauseMenu} from "../components";
import {SwarmArena} from "../arena/arena";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../generated/config";
import type {MagazineConfig, WeaponConfig} from "../../generated/config";
import {isConnectedClient, isNetworked, isPlayPhase, presentsPredictedEffects, simulationStepMs, snappedTo, SWARM_CONFIG_FILE} from "../session";
import {playShootSound} from "../audio/sounds";
import {SwarmUiDisplaySystem} from "../ui/settings/uiDisplay";
import {shipLoadoutOf} from "../augments/augments";
import type {ShipLoadout} from "../augments/augments";
import {spawnEffectAt, spawnShipEffect} from "../fx/effects";
import {isShipModel} from "../flow/runOptions";

const BLINK_PHASES = 2;
const FULL_DEFLECTION = 1;
const VISIBLE_OPACITY = 1;
const NO_EXTENT = 0;
const NO_AIM = 0;
const NEXT_PRESS = 1;
const ONE_SHOT = 1;
const HALF_TURN_RAD = Math.PI;
const NO_JITTER_RAD = 0;
const FIRST_SHOT_ORDINAL = 0;
const JITTER_SEED = 0x9e3779b9;
const JITTER_TICK_FACTOR = 0x85ebca6b;
const JITTER_OWNER_FACTOR = 0xc2b2ae35;
const JITTER_ORDINAL_FACTOR = 0x27d4eb2f;
const JITTER_MIX_SHIFT = 16;
const JITTER_SPREAD = 2;
const UINT32_RANGE = 2 ** 32;
const BULLET_FIELD = "SwarmConfig.weapon.bullet";
const HEAVY_BULLET_FIELD = "SwarmConfig.weapon.heavyBullet";
const NEEDLE_BULLET_FIELD = "SwarmConfig.weapon.needleBullet";
const REAR_MUZZLE_FIELD = "SwarmConfig.effects.rearMuzzle";
const MAGAZINE_FULL_FIELD = "SwarmConfig.effects.magazineFull";
const COMMAND_ROWS = {write: {command: ShipCommand}, optional: {owner: GhostOwner}};
const SHIP_ROWS = {read: {input: ActionInput, sprite: Sprite}, write: {ship: Ship, position: LocalPosition}};
const WEAPON_ROWS = {read: {input: ActionInput, command: ShipCommand}, write: {ship: Ship}, optional: {owner: GhostOwner}};
const LOOK_ROWS = {read: {ship: Ship}, write: {sprite: Sprite}};
const MODEL_ROWS = {write: {ship: Ship, sprite: Sprite}};
const BULLET_VELOCITY_ROWS = {read: {bullet: Bullet}, write: {velocity: Velocity}};
const WITH_ENTITIES = {includeEntity: true} as const;

function mixedBits(value: number): number {
    const mixed = Math.imul(value ^ (value >>> JITTER_MIX_SHIFT), JITTER_TICK_FACTOR);
    return mixed ^ (mixed >>> JITTER_MIX_SHIFT);
}

function shotUnitOf(tick: number, ownerId: number, ordinal: number): number {
    const seeded = Math.imul(tick, JITTER_TICK_FACTOR) ^ Math.imul(ownerId, JITTER_OWNER_FACTOR) ^ Math.imul(ordinal, JITTER_ORDINAL_FACTOR) ^ JITTER_SEED;
    return (mixedBits(mixedBits(seeded)) >>> 0) / UINT32_RANGE;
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

function fireRateOf(ship: Ship, loadout: ShipLoadout, magazine: MagazineConfig): number {
    if (loadout.magazineCapacity <= 0) return loadout.fireRateShotsPerSecond;
    const multiplier = ship.magazineShots >= ONE_SHOT ? magazine.loadedFireRateMultiplier : magazine.emptyFireRateMultiplier;
    return loadout.fireRateShotsPerSecond * multiplier;
}

function bulletPrefabOf(weapon: WeaponConfig, loadout: ShipLoadout): PrefabAsset {
    if (loadout.needleStacks > 0) return requirePrefab(weapon.needleBullet, NEEDLE_BULLET_FIELD, SWARM_CONFIG_FILE);
    if (loadout.firesHeavyBullets) return requirePrefab(weapon.heavyBullet, HEAVY_BULLET_FIELD, SWARM_CONFIG_FILE);
    return requirePrefab(weapon.bullet, BULLET_FIELD, SWARM_CONFIG_FILE);
}

export class ShipCommandSystem extends System {
    private _ships = this.createEntityQuery([Ship, ShipCommand], [InterpolatedGhost]);
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _actions!: ProjectInputActions;
    private _pointer: WorldPosition = {x: 0, y: 0};
    private _localOwner = NO_GHOST_OWNER;
    private _aimsAtPointer = false;
    private _bombPressed = false;
    private _restartPressed = false;
    private _rerollPressed = false;
    private _skipPressed = false;
    private _augmentChoice = NO_AUGMENT_CHOICE;
    private _shipChoice = NO_RUN_OPTION_CHOICE;
    private _difficultyChoice = NO_RUN_OPTION_CHOICE;
    private _choiceActions!: readonly InputAction[];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmUiDisplaySystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._ships);
        this._actions = projectInputActionsOf(this.world);
        this._choiceActions = [this._actions.chooseFirstAugment, this._actions.chooseSecondAugment, this._actions.chooseThirdAugment];
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input), state = this.world.resources.get(SwarmState), phase = state.phase, actions = this._actions;
        const menuOpen = this._pauseMenus.hasEntity();
        const choosing = phase === SwarmPhase.Choosing && !menuOpen;
        this._aimsAtPointer = input.actionHeld(actions.fireAtPointer);
        this._bombPressed = phase === SwarmPhase.Playing && !menuOpen && input.actionPressed(actions.bomb);
        this._restartPressed = phase === SwarmPhase.GameOver && input.actionPressed(actions.restart);
        this._augmentChoice = choosing ? this.pressedChoice(input, state.augmentChoices.length) : NO_AUGMENT_CHOICE;
        this._rerollPressed = choosing && input.actionPressed(actions.reroll);
        this._skipPressed = choosing && input.actionPressed(actions.skipAugment);
        const options = this.world.resources.tryGet(SwarmRunOptions);
        this._shipChoice = options?.ship ?? NO_RUN_OPTION_CHOICE;
        this._difficultyChoice = options?.difficulty ?? NO_RUN_OPTION_CHOICE;
        if (this._aimsAtPointer) pointerWorldPositionInto(this._pointer, this.world.resources.get(SwarmArena).view, input.pointerX, input.pointerY);
        this._localOwner = localGhostOwnerOf(this.world);
        this._ships.stream(COMMAND_ROWS, INCLUDING_DISABLED).consume(({command, owner}) => this.write(command, owner?.connectionId ?? NO_GHOST_OWNER));
    }

    private write(command: ShipCommand, ownerId: number): typeof Unchanged | undefined {
        if (ownerId !== this._localOwner) return Unchanged;
        const pressed = this._aimsAtPointer || this._bombPressed || this._restartPressed || this._rerollPressed || this._skipPressed || this._augmentChoice !== NO_AUGMENT_CHOICE;
        if (!pressed && command.ship === this._shipChoice && command.difficulty === this._difficultyChoice) return Unchanged;
        if (this._aimsAtPointer) {
            command.aimXUnits = this._pointer.x;
            command.aimYUnits = this._pointer.y;
        }
        if (this._bombPressed) command.bombPresses += NEXT_PRESS;
        if (this._restartPressed) command.restartPresses += NEXT_PRESS;
        if (this._rerollPressed) command.rerollPresses += NEXT_PRESS;
        if (this._skipPressed) command.skipPresses += NEXT_PRESS;
        if (this._augmentChoice !== NO_AUGMENT_CHOICE) {
            command.augmentChoice = this._augmentChoice;
            command.augmentPresses += NEXT_PRESS;
        }
        command.ship = this._shipChoice;
        command.difficulty = this._difficultyChoice;
        return undefined;
    }

    private pressedChoice(input: Input, offered: number): number {
        const actions = this._choiceActions;
        if (offered > actions.length) {
            throw new Error(`SwarmConfig.augments.choices offers ${offered} augments but there are only ${actions.length} choice actions: lower "choices" in ${SWARM_CONFIG_FILE}`);
        }
        for (let choice = 0; choice < offered; choice++) if (input.actionPressed(actions[choice])) return choice;
        return NO_AUGMENT_CHOICE;
    }
}

export class ShipSystem extends System {
    private _ships = this.createEntityQuery([Ship, ActionInput, LocalPosition, Sprite], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _playing = false;
    private _snapsToNetworkSteps = false;
    private _stepMs = 0;
    private _arena!: SwarmArena;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedMotionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._ships);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        this._playing = isPlayPhase(resources.get(SwarmState).phase);
        this._stepMs = simulationStepMs(this.world);
        this._snapsToNetworkSteps = isNetworked(this.world);
        this._arena = resources.get(SwarmArena);
        this._ships.stream(SHIP_ROWS).consume(({input, sprite, ship, position}) => {
            if (this._playing) this.move(input, sprite.image?.sizeX ?? NO_EXTENT, sprite.image?.sizeY ?? NO_EXTENT, ship);
            position.x = ship.xUnits;
            position.y = ship.yUnits;
        });
    }

    private move(input: ReadonlyActionInput, widthUnits: number, heightUnits: number, ship: Ship): void {
        ship.invulnerableRemainingMs = Math.max(0, ship.invulnerableRemainingMs - this._stepMs);
        this.steer(input, widthUnits, heightUnits, ship, shipLoadoutOf(this.world, ship.model).moveSpeedUnitsPerSecond);
        if (!this._snapsToNetworkSteps) return;
        ship.xUnits = snappedTo(ship.xUnits, NETWORK_POSITION_STEP_UNITS);
        ship.yUnits = snappedTo(ship.yUnits, NETWORK_POSITION_STEP_UNITS);
        ship.invulnerableRemainingMs = snappedTo(ship.invulnerableRemainingMs, NETWORK_TIMER_STEP_MS);
    }

    private steer(input: ReadonlyActionInput, widthUnits: number, heightUnits: number, ship: Ship, speedUnitsPerSecond: number): void {
        const actions = this._actions;
        const right = actionInputAxis(input, actions.moveRight, actions.moveLeft);
        const down = actionInputAxis(input, actions.moveDown, actions.moveUp);
        if (right !== 0 || down !== 0) {
            const deflection = Math.hypot(right, down);
            const distance = speedUnitsPerSecond * this._stepMs / MS_PER_SECOND * Math.min(FULL_DEFLECTION, deflection) / deflection;
            ship.xUnits += right * distance;
            ship.yUnits += down * distance;
        }
        const arena = this._arena;
        const limitX = Math.max(0, arena.halfWidthUnits - widthUnits * HALF);
        const limitY = Math.max(0, arena.halfHeightUnits - heightUnits * HALF);
        ship.xUnits = Math.min(limitX, Math.max(-limitX, ship.xUnits));
        ship.yUnits = Math.min(limitY, Math.max(-limitY, ship.yUnits));
    }
}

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

export class BulletVelocitySystem extends System {
    private _bullets = this.createEntityQuery([Bullet, Velocity, PredictedGhost]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipWeaponSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedMotionSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._bullets);
    }

    onUpdate(): void {
        this._bullets.stream(BULLET_VELOCITY_ROWS, INCLUDING_DISABLED).consume(({bullet, velocity}) => {
            if (velocity.xUnitsPerSecond === bullet.xUnitsPerSecond && velocity.yUnitsPerSecond === bullet.yUnitsPerSecond) return Unchanged;
            velocity.xUnitsPerSecond = bullet.xUnitsPerSecond;
            velocity.yUnitsPerSecond = bullet.yUnitsPerSecond;
            return undefined;
        });
    }
}

export class ShipLookSystem extends System {
    private _ships = this.createEntityQuery([Ship, Sprite]);
    private _playing = false;
    private _blinkIntervalMs = 0;
    private _config!: SwarmConfig;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._ships);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(SwarmConfig);
        this._playing = isPlayPhase(this.world.resources.get(SwarmState).phase);
        this._blinkIntervalMs = this._config.ship.blinkIntervalMs;
        this._ships.stream(MODEL_ROWS).consume(({ship, sprite}) => {
            if (ship.shownModel === ship.model || !isShipModel(this._config, ship.model)) return Unchanged;
            ship.shownModel = ship.model;
            const image = this._config.shipModels[ship.model].sprite;
            if (image !== undefined) sprite.image = image;
            return undefined;
        });
        this._ships.stream(LOOK_ROWS).consume(({ship, sprite}) => {
            sprite.opacity = this.opacityOf(ship.invulnerableRemainingMs);
        });
    }

    private opacityOf(invulnerableRemainingMs: number): number {
        if (!this._playing) return HIDDEN_OPACITY;
        if (invulnerableRemainingMs <= 0) return VISIBLE_OPACITY;
        return Math.floor(invulnerableRemainingMs / this._blinkIntervalMs) % BLINK_PHASES === 0 ? VISIBLE_OPACITY : HIDDEN_OPACITY;
    }
}

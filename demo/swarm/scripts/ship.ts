import {BeforeTranslationSystemGroup, commandBufferOf, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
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
    spawnGhost,
} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {pointerWorldPositionInto} from "@jsengine/engine/rendering";
import type {WorldPosition} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Velocity} from "@jsengine/engine/motion";
import {HALF, MS_PER_SECOND} from "@jsengine/engine/math";
import {requirePrefab} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {Bullet, HIDDEN_OPACITY, NETWORK_POSITION_STEP_UNITS, NETWORK_TIMER_STEP_MS, Ship, ShipCommand} from "./components";
import {SwarmPhase, SwarmState} from "./resources";
import {SwarmArena} from "./arena";
import {SWARM_CONFIG_FILE, SwarmConfig} from "./config";
import type {ShipConfig, WeaponConfig} from "./config";
import {isNetworked, presentsPredictedEffects, simulationStepMs, snappedTo} from "./session";
import {playShootSound} from "./sounds";
import {SwarmUiDisplaySystem} from "./uiDisplay";

const BLINK_PHASES = 2;
const FULL_DEFLECTION = 1;
const VISIBLE_OPACITY = 1;
const NO_EXTENT = 0;
const NO_AIM = 0;
const NEXT_PRESS = 1;
const COMMAND_ROWS = {write: {command: ShipCommand}, optional: {owner: GhostOwner}};
const SHIP_ROWS = {read: {input: ActionInput, sprite: Sprite}, write: {ship: Ship, position: LocalPosition}};
const WEAPON_ROWS = {read: {input: ActionInput, command: ShipCommand}, write: {ship: Ship}, optional: {owner: GhostOwner}};
const LOOK_ROWS = {read: {ship: Ship}, write: {sprite: Sprite}};
const BULLET_VELOCITY_ROWS = {read: {bullet: Bullet}, write: {velocity: Velocity}};

export class ShipCommandSystem extends System {
    private _ships = this.createEntityQuery([Ship, ShipCommand], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _pointer: WorldPosition = {x: 0, y: 0};
    private _localOwner = NO_GHOST_OWNER;
    private _aimsAtPointer = false;
    private _bombPressed = false;
    private _restartPressed = false;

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
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input), phase = this.world.resources.get(SwarmState).phase, actions = this._actions;
        this._aimsAtPointer = input.actionHeld(actions.fireAtPointer);
        this._bombPressed = phase === SwarmPhase.Playing && input.actionPressed(actions.bomb);
        this._restartPressed = phase === SwarmPhase.GameOver && input.actionPressed(actions.restart);
        if (!this._aimsAtPointer && !this._bombPressed && !this._restartPressed) return;
        if (this._aimsAtPointer) pointerWorldPositionInto(this._pointer, this.world.resources.get(SwarmArena).view, input.pointerX, input.pointerY);
        this._localOwner = localGhostOwnerOf(this.world);
        this._ships.stream(COMMAND_ROWS, INCLUDING_DISABLED).consume(({command, owner}) => this.write(command, owner?.connectionId ?? NO_GHOST_OWNER));
    }

    private write(command: ShipCommand, ownerId: number): typeof Unchanged | undefined {
        if (ownerId !== this._localOwner) return Unchanged;
        if (this._aimsAtPointer) {
            command.aimXUnits = this._pointer.x;
            command.aimYUnits = this._pointer.y;
        }
        if (this._bombPressed) command.bombPresses += NEXT_PRESS;
        if (this._restartPressed) command.restartPresses += NEXT_PRESS;
        return undefined;
    }
}

export class ShipSystem extends System {
    private _ships = this.createEntityQuery([Ship, ActionInput, LocalPosition, Sprite], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _playing = false;
    private _snapsToNetworkSteps = false;
    private _stepMs = 0;
    private _shipConfig!: ShipConfig;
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
        this._playing = resources.get(SwarmState).phase === SwarmPhase.Playing;
        this._stepMs = simulationStepMs(this.world);
        this._snapsToNetworkSteps = isNetworked(this.world);
        this._shipConfig = resources.get(SwarmConfig).ship;
        this._arena = resources.get(SwarmArena);
        this._ships.stream(SHIP_ROWS).consume(({input, sprite, ship, position}) => {
            if (this._playing) this.move(input, sprite.image?.sizeX ?? NO_EXTENT, sprite.image?.sizeY ?? NO_EXTENT, ship);
            position.x = ship.xUnits;
            position.y = ship.yUnits;
        });
    }

    private move(input: ReadonlyActionInput, widthUnits: number, heightUnits: number, ship: Ship): void {
        ship.invulnerableRemainingMs = Math.max(0, ship.invulnerableRemainingMs - this._stepMs);
        this.steer(input, widthUnits, heightUnits, ship);
        if (!this._snapsToNetworkSteps) return;
        ship.xUnits = snappedTo(ship.xUnits, NETWORK_POSITION_STEP_UNITS);
        ship.yUnits = snappedTo(ship.yUnits, NETWORK_POSITION_STEP_UNITS);
        ship.invulnerableRemainingMs = snappedTo(ship.invulnerableRemainingMs, NETWORK_TIMER_STEP_MS);
    }

    private steer(input: ReadonlyActionInput, widthUnits: number, heightUnits: number, ship: Ship): void {
        const actions = this._actions;
        const right = actionInputAxis(input, actions.moveRight, actions.moveLeft);
        const down = actionInputAxis(input, actions.moveDown, actions.moveUp);
        if (right !== 0 || down !== 0) {
            const deflection = Math.hypot(right, down);
            const distance = this._shipConfig.speedUnitsPerSecond * this._stepMs / MS_PER_SECOND * Math.min(FULL_DEFLECTION, deflection) / deflection;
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
    private _stepMs = 0;
    private _weapon!: WeaponConfig;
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
        this._weapon = resources.get(SwarmConfig).weapon;
        this._buffer = commandBufferOf(this.world);
        this._ships.stream(WEAPON_ROWS).consume(({input, command, ship, owner}) => {
            this.updateCooldown(input, command.aimXUnits, command.aimYUnits, ship, owner?.connectionId ?? NO_GHOST_OWNER);
            if (this._snapsToNetworkSteps) ship.fireCooldownMs = snappedTo(ship.fireCooldownMs, NETWORK_TIMER_STEP_MS);
        });
    }

    private updateCooldown(input: ReadonlyActionInput, aimXUnits: number, aimYUnits: number, ship: Ship, ownerId: number): void {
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
            return;
        }
        if (ship.fireCooldownMs > 0) return;
        const weapon = this._weapon;
        const overshootMs = ship.fireCooldownMs;
        const shotIntervalMs = MS_PER_SECOND / weapon.fireRateShotsPerSecond;
        ship.fireCooldownMs = Math.max(0, shotIntervalMs + overshootMs);
        this.spawnBullet(weapon, ship, ownerId, weapon.bulletSpeedUnitsPerSecond / Math.hypot(right, down), right, down);
    }

    private spawnBullet(weapon: WeaponConfig, ship: Ship, ownerId: number, speed: number, right: number, down: number): void {
        const bullet = spawnGhost(this.world, this._buffer, requirePrefab(weapon.bullet, "SwarmConfig.weapon.bullet", SWARM_CONFIG_FILE));
        if (bullet === undefined) return;
        const xUnitsPerSecond = this.bulletSpeedOf(right * speed), yUnitsPerSecond = this.bulletSpeedOf(down * speed);
        const velocity = bullet.rootComponent(Velocity);
        velocity.xUnitsPerSecond = xUnitsPerSecond;
        velocity.yUnitsPerSecond = yUnitsPerSecond;
        const shot = bullet.rootComponent(Bullet);
        shot.xUnitsPerSecond = xUnitsPerSecond;
        shot.yUnitsPerSecond = yUnitsPerSecond;
        const position = bullet.rootComponent(LocalPosition);
        position.x = ship.xUnits;
        position.y = ship.yUnits;
        bullet.rootComponent(GhostOwner).connectionId = ownerId;
        if (this._presentsEffects) playShootSound(this.world);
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
        this._playing = this.world.resources.get(SwarmState).phase === SwarmPhase.Playing;
        this._blinkIntervalMs = this.world.resources.get(SwarmConfig).ship.blinkIntervalMs;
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

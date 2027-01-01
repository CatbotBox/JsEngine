import {commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputHeld, GhostOwner, InterpolatedGhost, PredictedSimulationGroup, PredictionTick, spawnGhost} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {TanksConfig} from "../generated/resources";
import type {PowerUpKind, TankKind} from "../generated/resources";
import {isAlive, NETWORK_POSITION_STEP_UNITS, NO_PLAYER, Shell, Tank} from "./components";
import {directionIndexOf, directionXOf, directionYOf} from "./directions";
import {snappedTo, TANKS_CONFIG_FILE, tickSecondsOf, ticksOf} from "./session";
import {TankDriveSystem} from "./tankDriveSystem";
import {tankKindAt} from "./tankKinds";
import {activePowerUpOf, extraWallBouncesOf, fireCooldownMultiplierOf, spreadShellsOf} from "./powerUps/powerUps";

const SHELL_PREFAB_FIELD = "TanksConfig.shellPrefab";
const FIRST_SPREAD_SIDE = 1;
const NO_SPREAD_DIRECTIONS = 0;
const WEAPON_ROWS = {read: {input: ActionInput, owner: GhostOwner, position: LocalPosition}, write: {tank: Tank}};

function firingEndsProtection(tank: Readonly<Tank>): boolean {
    return tank.playerNumber === NO_PLAYER;
}

export class TankWeaponSystem extends System {
    private _tanks = this.createEntityQuery([Tank, ActionInput, GhostOwner, LocalPosition], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;
    private _standardPrefab!: PrefabAsset;
    private _salvoPrefab!: PrefabAsset;
    private _tick = 0;
    private _lifetimeTicks = 0;
    private _tickSeconds = 0;
    private _barrelUnits = 0;
    private _shellUnitsPerTick = 0;
    private _wallBounces = 0;
    private _ownerId = 0;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankDriveSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._tanks);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const config = this._config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._standardPrefab = requirePrefab(config.shellPrefab, SHELL_PREFAB_FIELD, TANKS_CONFIG_FILE);
        this._tick = this.world.resources.get(PredictionTick).tick;
        this._lifetimeTicks = ticksOf(this.world, config.shell.lifetimeMs);
        this._tickSeconds = tickSecondsOf(this.world);
        this._tanks.stream(WEAPON_ROWS).consume(({input, owner, position, tank}) => this.updateWeapon(input, owner.connectionId, position.x, position.y, tank));
    }

    private updateWeapon(input: ReadonlyActionInput, ownerId: number, x: number, y: number, tank: Tank): typeof Unchanged | undefined {
        if (!isAlive(tank) || this._tick < tank.nextFireTick || !actionInputHeld(input, this._actions.fire)) return Unchanged;
        const config = this._config, kind = tankKindAt(config, tank.kind), powerUp = activePowerUpOf(config, tank, this._tick);
        tank.nextFireTick = this._tick + ticksOf(this.world, config.tank.fireCooldownMs * kind.fireCooldownMultiplier * fireCooldownMultiplierOf(powerUp));
        if (firingEndsProtection(tank)) tank.protectedUntilTick = Math.min(tank.protectedUntilTick, this._tick);
        this.aimSalvo(kind, powerUp, ownerId);
        this.fire(tank, tank.heading, x, y);
        const spreadShells = spreadShellsOf(powerUp), spreadDirections = powerUp?.spreadDirections ?? NO_SPREAD_DIRECTIONS;
        for (let side = FIRST_SPREAD_SIDE; side <= spreadShells; side++) {
            this.fire(tank, tank.heading - side * spreadDirections, x, y);
            this.fire(tank, tank.heading + side * spreadDirections, x, y);
        }
        return undefined;
    }

    private aimSalvo(kind: TankKind, powerUpOrNone: PowerUpKind | undefined, ownerId: number): void {
        const config = this._config;
        this._salvoPrefab = kind.shellPrefab ?? this._standardPrefab;
        this._barrelUnits = config.tank.barrelLengthUnits * kind.barrelLengthMultiplier;
        this._shellUnitsPerTick = config.shell.speedUnitsPerSecond * kind.shellSpeedMultiplier * this._tickSeconds;
        this._wallBounces = config.shell.wallBounces + kind.extraWallBounces + extraWallBouncesOf(powerUpOrNone);
        this._ownerId = ownerId;
    }

    private fire(tank: Readonly<Tank>, heading: number, x: number, y: number): void {
        const spawned = spawnGhost(this.world, this._buffer, this._salvoPrefab);
        if (spawned === undefined) return;
        const direction = directionIndexOf(heading), directionX = directionXOf(direction), directionY = directionYOf(direction);
        const position = spawned.rootComponent(LocalPosition);
        position.x = snappedTo(x + directionX * this._barrelUnits, NETWORK_POSITION_STEP_UNITS);
        position.y = snappedTo(y + directionY * this._barrelUnits, NETWORK_POSITION_STEP_UNITS);
        const shell = spawned.rootComponent(Shell);
        shell.stepXUnits = snappedTo(directionX * this._shellUnitsPerTick, NETWORK_POSITION_STEP_UNITS);
        shell.stepYUnits = snappedTo(directionY * this._shellUnitsPerTick, NETWORK_POSITION_STEP_UNITS);
        shell.expiryTick = this._tick + this._lifetimeTicks;
        shell.team = tank.team;
        shell.kind = tank.kind;
        shell.wallBounces = this._wallBounces;
        spawned.rootComponent(GhostOwner).connectionId = this._ownerId;
    }
}

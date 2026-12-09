import {commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputHeld, GhostOwner, InterpolatedGhost, PredictedSimulationGroup, PredictionTick, spawnGhost} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {TanksConfig} from "../generated/config";
import {isAlive, NETWORK_POSITION_STEP_UNITS, Shell, Tank} from "./components";
import {directionIndexOf, directionXOf, directionYOf} from "./directions";
import {snappedTo, TANKS_CONFIG_FILE, tickSecondsOf, ticksOf} from "./session";
import {TankDriveSystem} from "./tankDriveSystem";

const SHELL_PREFAB_FIELD = "TanksConfig.shellPrefab";
const WEAPON_ROWS = {read: {input: ActionInput, owner: GhostOwner, position: LocalPosition}, write: {tank: Tank}};

export class TankWeaponSystem extends System {
    private _tanks = this.createEntityQuery([Tank, ActionInput, GhostOwner, LocalPosition], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _buffer!: EntityCommandBuffer;
    private _prefab!: PrefabAsset;
    private _tick = 0;
    private _cooldownTicks = 0;
    private _lifetimeTicks = 0;
    private _barrelUnits = 0;
    private _shellUnitsPerTick = 0;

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
        const config = this.world.resources.get(TanksConfig);
        this._buffer = commandBufferOf(this.world);
        this._prefab = requirePrefab(config.shellPrefab, SHELL_PREFAB_FIELD, TANKS_CONFIG_FILE);
        this._tick = this.world.resources.get(PredictionTick).tick;
        this._cooldownTicks = ticksOf(this.world, config.tank.fireCooldownMs);
        this._lifetimeTicks = ticksOf(this.world, config.shell.lifetimeMs);
        this._barrelUnits = config.tank.barrelLengthUnits;
        this._shellUnitsPerTick = config.shell.speedUnitsPerSecond * tickSecondsOf(this.world);
        this._tanks.stream(WEAPON_ROWS).consume(({input, owner, position, tank}) => this.updateWeapon(input, owner.connectionId, position.x, position.y, tank));
    }

    private updateWeapon(input: ReadonlyActionInput, ownerId: number, x: number, y: number, tank: Tank): typeof Unchanged | undefined {
        if (!isAlive(tank) || this._tick < tank.nextFireTick || !actionInputHeld(input, this._actions.fire)) return Unchanged;
        tank.nextFireTick = this._tick + this._cooldownTicks;
        tank.protectedUntilTick = Math.min(tank.protectedUntilTick, this._tick);
        this.fire(tank, x, y, ownerId);
        return undefined;
    }

    private fire(tank: Tank, x: number, y: number, ownerId: number): void {
        const spawned = spawnGhost(this.world, this._buffer, this._prefab);
        if (spawned === undefined) return;
        const direction = directionIndexOf(tank.heading), directionX = directionXOf(direction), directionY = directionYOf(direction);
        const position = spawned.rootComponent(LocalPosition);
        position.x = snappedTo(x + directionX * this._barrelUnits, NETWORK_POSITION_STEP_UNITS);
        position.y = snappedTo(y + directionY * this._barrelUnits, NETWORK_POSITION_STEP_UNITS);
        const shell = spawned.rootComponent(Shell);
        shell.stepXUnits = snappedTo(directionX * this._shellUnitsPerTick, NETWORK_POSITION_STEP_UNITS);
        shell.stepYUnits = snappedTo(directionY * this._shellUnitsPerTick, NETWORK_POSITION_STEP_UNITS);
        shell.expiryTick = this._tick + this._lifetimeTicks;
        shell.team = tank.team;
        spawned.rootComponent(GhostOwner).connectionId = ownerId;
    }
}

import {commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputHeld, GhostOwner, InterpolatedGhost, PredictedSimulationGroup, spawnGhost} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {requirePrefab} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {TanksConfig} from "../generated/config";
import {ALIVE, NETWORK_POSITION_STEP_UNITS, Shell, Tank} from "./components";
import {directionIndexOf, directionXOf, directionYOf} from "./directions";
import {snappedTo, TANKS_CONFIG_FILE, tickSecondsOf, ticksOf} from "./session";
import {TankDriveSystem} from "./tankDriveSystem";

const SHELL_PREFAB_FIELD = "TanksConfig.shellPrefab";
const READY = 0;
const WEAPON_ROWS = {read: {input: ActionInput, owner: GhostOwner}, write: {tank: Tank}};

export class TankWeaponSystem extends System {
    private _tanks = this.createEntityQuery([Tank, ActionInput, GhostOwner], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _buffer!: EntityCommandBuffer;
    private _prefab!: PrefabAsset;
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
        this._cooldownTicks = ticksOf(this.world, config.tank.fireCooldownMs);
        this._lifetimeTicks = ticksOf(this.world, config.shell.lifetimeMs);
        this._barrelUnits = config.tank.barrelLengthUnits;
        this._shellUnitsPerTick = config.shell.speedUnitsPerSecond * tickSecondsOf(this.world);
        this._tanks.stream(WEAPON_ROWS).consume(({input, owner, tank}) => this.updateWeapon(input, owner.connectionId, tank));
    }

    private updateWeapon(input: ReadonlyActionInput, ownerId: number, tank: Tank): typeof Unchanged | undefined {
        const cooling = tank.fireCooldownTicks > READY;
        if (cooling) tank.fireCooldownTicks--;
        if (cooling || tank.respawnRemainingTicks > ALIVE || !actionInputHeld(input, this._actions.fire)) return cooling ? undefined : Unchanged;
        tank.fireCooldownTicks = this._cooldownTicks;
        this.fire(tank, ownerId);
        return undefined;
    }

    private fire(tank: Tank, ownerId: number): void {
        const spawned = spawnGhost(this.world, this._buffer, this._prefab);
        if (spawned === undefined) return;
        const direction = directionIndexOf(tank.heading), directionX = directionXOf(direction), directionY = directionYOf(direction);
        const position = spawned.rootComponent(LocalPosition);
        position.x = snappedTo(tank.xUnits + directionX * this._barrelUnits, NETWORK_POSITION_STEP_UNITS);
        position.y = snappedTo(tank.yUnits + directionY * this._barrelUnits, NETWORK_POSITION_STEP_UNITS);
        const shell = spawned.rootComponent(Shell);
        shell.stepXUnits = snappedTo(directionX * this._shellUnitsPerTick, NETWORK_POSITION_STEP_UNITS);
        shell.stepYUnits = snappedTo(directionY * this._shellUnitsPerTick, NETWORK_POSITION_STEP_UNITS);
        shell.remainingTicks = this._lifetimeTicks;
        spawned.rootComponent(GhostOwner).connectionId = ownerId;
    }
}

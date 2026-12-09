import {System, Unchanged} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, GhostTeleport, InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {Velocity} from "@jsengine/engine/motion";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {TanksConfig} from "../generated/config";
import {ArenaBlocks, NO_BLOCK} from "./arenaBlocks";
import {ALIVE, HEADING_STEP_DIRECTIONS, isAlive, NETWORK_POSITION_STEP_UNITS, READY_TO_FIRE, Tank} from "./components";
import {directionIndexOf, directionXOf, directionYOf, wrappedHeading} from "./directions";
import {snappedTo, tickSecondsOf, ticksOf} from "./session";

const STILL = 0;
const DRIVE_ROWS = {read: {input: ActionInput, collider: AABBCollider}, write: {tank: Tank, position: LocalPosition, velocity: Velocity, teleport: GhostTeleport}};

export class TankDriveSystem extends System {
    private _tanks = this.createEntityQuery([Tank, ActionInput, AABBCollider, LocalPosition, Velocity, GhostTeleport], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _blocks!: ArenaBlocks;
    private _tick = 0;
    private _tickSeconds = 0;
    private _moveUnitsPerTick = 0;
    private _turnDirectionsPerTick = 0;
    private _protectionTicks = 0;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._tanks);
        this._actions = projectInputActionsOf(this.world);
        this._blocks = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        const tuning = this.world.resources.get(TanksConfig).tank;
        this._tick = this.world.resources.get(PredictionTick).tick;
        this._tickSeconds = tickSecondsOf(this.world);
        this._moveUnitsPerTick = tuning.moveSpeedUnitsPerSecond * this._tickSeconds;
        this._turnDirectionsPerTick = tuning.turnDirectionsPerSecond * this._tickSeconds;
        this._protectionTicks = ticksOf(this.world, tuning.spawnProtectionMs);
        this._tanks.stream(DRIVE_ROWS).consume(({input, collider, tank, position, velocity, teleport}) => isAlive(tank)
            ? this.drive(input, collider.halfExtentX, collider.halfExtentY, tank, position, velocity)
            : this.waitToRespawn(tank, position, velocity, teleport));
    }

    private waitToRespawn(tank: Tank, position: LocalPosition, velocity: Velocity, teleport: GhostTeleport): typeof Unchanged | undefined {
        if (this._tick < tank.respawnTick) return this.stopped(velocity);
        teleport.count++;
        position.x = tank.spawnXUnits;
        position.y = tank.spawnYUnits;
        tank.heading = tank.spawnHeading;
        tank.respawnTick = ALIVE;
        tank.protectedUntilTick = this._tick + this._protectionTicks;
        tank.nextFireTick = READY_TO_FIRE;
        this.stopped(velocity);
        return undefined;
    }

    private stopped(velocity: Velocity): typeof Unchanged | undefined {
        if (velocity.xUnitsPerSecond === STILL && velocity.yUnitsPerSecond === STILL) return Unchanged;
        velocity.xUnitsPerSecond = STILL;
        velocity.yUnitsPerSecond = STILL;
        return undefined;
    }

    private drive(input: ReadonlyActionInput, halfX: number, halfY: number, tank: Tank, position: LocalPosition, velocity: Velocity): typeof Unchanged | undefined {
        const actions = this._actions;
        const turn = actionInputAxis(input, actions.turnRight, actions.turnLeft);
        const heading = wrappedHeading(snappedTo(tank.heading + turn * this._turnDirectionsPerTick, HEADING_STEP_DIRECTIONS));
        const distance = actionInputAxis(input, actions.forward, actions.back) * this._moveUnitsPerTick;
        if (heading === tank.heading && distance === STILL) return this.stopped(velocity);
        tank.heading = heading;
        const direction = directionIndexOf(heading), dx = snappedTo(directionXOf(direction) * distance, NETWORK_POSITION_STEP_UNITS);
        const dy = snappedTo(directionYOf(direction) * distance, NETWORK_POSITION_STEP_UNITS);
        const fromX = position.x, fromY = position.y;
        const x = this.resolvedX(fromX + dx, fromY, dx, halfX, halfY);
        const y = this.resolvedY(x, fromY + dy, dy, halfX, halfY);
        position.x = x;
        position.y = y;
        velocity.xUnitsPerSecond = (x - fromX) / this._tickSeconds;
        velocity.yUnitsPerSecond = (y - fromY) / this._tickSeconds;
        return undefined;
    }

    private resolvedX(x: number, y: number, dx: number, halfX: number, halfY: number): number {
        const blocks = this._blocks;
        const block = dx === STILL ? NO_BLOCK : blocks.blockOverlapping(x, y, halfX, halfY);
        if (block === NO_BLOCK) return x;
        return dx > STILL ? blocks.minXAt(block) - halfX : blocks.maxXAt(block) + halfX;
    }

    private resolvedY(x: number, y: number, dy: number, halfX: number, halfY: number): number {
        const blocks = this._blocks;
        const block = dy === STILL ? NO_BLOCK : blocks.blockOverlapping(x, y, halfX, halfY);
        if (block === NO_BLOCK) return y;
        return dy > STILL ? blocks.minYAt(block) - halfY : blocks.maxYAt(block) + halfY;
    }
}

import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, InterpolatedGhost, PredictedMotionSystem, PredictedSimulationGroup} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {Velocity} from "@jsengine/engine/motion";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {TanksConfig} from "../generated/config";
import {ArenaBlocks, NO_BLOCK} from "./arenaBlocks";
import {ALIVE, HEADING_STEP_DIRECTIONS, NETWORK_POSITION_STEP_UNITS, Tank} from "./components";
import {directionIndexOf, directionXOf, directionYOf, wrappedHeading} from "./directions";
import {snappedTo, tickSecondsOf} from "./session";

const STILL = 0;
const READY = 0;
const DRIVE_ROWS = {read: {input: ActionInput, collider: AABBCollider}, write: {tank: Tank, position: LocalPosition, velocity: Velocity}};

export class TankDriveSystem extends System {
    private _tanks = this.createEntityQuery([Tank, ActionInput, AABBCollider, LocalPosition, Velocity], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;
    private _blocks!: ArenaBlocks;
    private _tickSeconds = 0;
    private _moveUnitsPerTick = 0;
    private _turnDirectionsPerTick = 0;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedMotionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._tanks);
        this._actions = projectInputActionsOf(this.world);
        this._blocks = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        const tuning = this.world.resources.get(TanksConfig).tank;
        this._tickSeconds = tickSecondsOf(this.world);
        this._moveUnitsPerTick = tuning.moveSpeedUnitsPerSecond * this._tickSeconds;
        this._turnDirectionsPerTick = tuning.turnDirectionsPerSecond * this._tickSeconds;
        this._tanks.stream(DRIVE_ROWS).consume(({input, collider, tank, position, velocity}) => {
            const driving = tank.respawnRemainingTicks === ALIVE, fromX = tank.xUnits, fromY = tank.yUnits;
            if (driving) this.drive(input, collider.halfExtentX, collider.halfExtentY, tank);
            else this.waitToRespawn(tank);
            velocity.xUnitsPerSecond = driving ? (tank.xUnits - fromX) / this._tickSeconds : STILL;
            velocity.yUnitsPerSecond = driving ? (tank.yUnits - fromY) / this._tickSeconds : STILL;
            position.x = tank.xUnits;
            position.y = tank.yUnits;
        });
    }

    private waitToRespawn(tank: Tank): void {
        tank.respawnRemainingTicks--;
        if (tank.respawnRemainingTicks > ALIVE) return;
        tank.xUnits = tank.spawnXUnits;
        tank.yUnits = tank.spawnYUnits;
        tank.heading = tank.spawnHeading;
        tank.fireCooldownTicks = READY;
    }

    private drive(input: ReadonlyActionInput, halfX: number, halfY: number, tank: Tank): void {
        const actions = this._actions;
        const turn = actionInputAxis(input, actions.turnRight, actions.turnLeft);
        tank.heading = wrappedHeading(snappedTo(tank.heading + turn * this._turnDirectionsPerTick, HEADING_STEP_DIRECTIONS));
        const distance = actionInputAxis(input, actions.forward, actions.back) * this._moveUnitsPerTick;
        if (distance === STILL) return;
        const direction = directionIndexOf(tank.heading);
        const dx = snappedTo(directionXOf(direction) * distance, NETWORK_POSITION_STEP_UNITS);
        const dy = snappedTo(directionYOf(direction) * distance, NETWORK_POSITION_STEP_UNITS);
        tank.xUnits = this.resolvedX(tank.xUnits + dx, tank.yUnits, dx, halfX, halfY);
        tank.yUnits = this.resolvedY(tank.xUnits, tank.yUnits + dy, dy, halfX, halfY);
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

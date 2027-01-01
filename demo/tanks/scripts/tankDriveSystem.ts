import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, GhostOwner, GhostTeleport, InterpolatedGhost, LagCompensatedPosition, lagCompensatedPositionOf, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {Velocity} from "@jsengine/engine/motion";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {TanksConfig} from "../generated/resources";
import {ArenaBlocks, NO_BLOCK} from "./arenaBlocks";
import {ALIVE, HEADING_STEP_DIRECTIONS, isAlive, NETWORK_POSITION_STEP_UNITS, NO_PLAYER, POWER_UP_OVER, READY_TO_FIRE, Tank} from "./components";
import {directionIndexOf, directionXOf, directionYOf, wrappedHeading} from "./directions";
import {snappedTo, tickSecondsOf, ticksOf} from "./session";
import {tankKindAt} from "./tankKinds";
import {activePowerUpOf, moveSpeedMultiplierOf} from "./powerUps/powerUps";

const STILL = 0;
const NOT_GATHERED = -1;
const DRIVE_ROWS = {read: {input: ActionInput, owner: GhostOwner, collider: AABBCollider}, write: {tank: Tank, position: LocalPosition, velocity: Velocity, teleport: GhostTeleport}};
const OBSTACLE_ROWS = {read: {tank: Tank, collider: AABBCollider}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class TankDriveSystem extends System {
    private _tanks = this.createEntityQuery([Tank, ActionInput, GhostOwner, AABBCollider, LocalPosition, Velocity, GhostTeleport], [InterpolatedGhost]);
    private _obstacles = this.createEntityQuery([Tank, LocalPosition, AABBCollider]);
    private readonly _obstacleEntities: Entity[] = [];
    private readonly _obstacleXs: number[] = [];
    private readonly _obstacleYs: number[] = [];
    private readonly _obstacleHalfXs: number[] = [];
    private readonly _obstacleHalfYs: number[] = [];
    private readonly _obstacleAlive: boolean[] = [];
    private readonly _obstacleSeen: boolean[] = [];
    private readonly _seen = new LagCompensatedPosition();
    private _actions!: ProjectInputActions;
    private _blocks!: ArenaBlocks;
    private _config!: TanksConfig;
    private _tick = 0;
    private _tickSeconds = 0;
    private _moveUnitsPerTick = 0;
    private _turnDirectionsPerTick = 0;
    private _playerProtectionTicks = 0;
    private _botProtectionTicks = 0;
    private _driven = NOT_GATHERED;
    private _fromX = 0;
    private _fromY = 0;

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
        const config = this._config = this.world.resources.get(TanksConfig), tuning = config.tank;
        this._tick = this.world.resources.get(PredictionTick).tick;
        this._tickSeconds = tickSecondsOf(this.world);
        this._moveUnitsPerTick = tuning.moveSpeedUnitsPerSecond * this._tickSeconds;
        this._turnDirectionsPerTick = tuning.turnDirectionsPerSecond * this._tickSeconds;
        this._playerProtectionTicks = ticksOf(this.world, tuning.spawnProtectionMs);
        this._botProtectionTicks = ticksOf(this.world, tuning.botSpawnProtectionMs);
        this.gatherObstacles();
        this._tanks.stream(DRIVE_ROWS, WITH_ENTITIES).consume(({entity, input, owner, collider, tank, position, velocity, teleport}) => {
            this._driven = this._obstacleEntities.indexOf(entity);
            this.seeObstaclesFrom(owner.connectionId);
            return isAlive(tank)
                ? this.drive(input, collider.halfExtentX, collider.halfExtentY, tank, position, velocity)
                : this.waitToRespawn(tank, position, velocity, teleport);
        });
    }

    private gatherObstacles(): void {
        const entities = this._obstacleEntities, alive = this._obstacleAlive, halfXs = this._obstacleHalfXs, halfYs = this._obstacleHalfYs;
        entities.length = alive.length = halfXs.length = halfYs.length = 0;
        this._obstacles.stream(OBSTACLE_ROWS, WITH_ENTITIES).consume(({entity, tank, collider}) => {
            entities.push(entity);
            alive.push(isAlive(tank));
            halfXs.push(collider.halfExtentX);
            halfYs.push(collider.halfExtentY);
        });
    }

    private seeObstaclesFrom(driverOwnerId: number): void {
        const entities = this._obstacleEntities, seen = this._seen;
        this._obstacleXs.length = this._obstacleYs.length = this._obstacleSeen.length = entities.length;
        for (let obstacle = 0; obstacle < entities.length; obstacle++) {
            this._obstacleSeen[obstacle] = obstacle !== this._driven && lagCompensatedPositionOf(this.world, driverOwnerId, entities[obstacle], seen);
            this._obstacleXs[obstacle] = seen.x;
            this._obstacleYs[obstacle] = seen.y;
        }
    }

    private markDrivenTankAlive(): void {
        if (this._driven !== NOT_GATHERED) this._obstacleAlive[this._driven] = true;
    }

    private waitToRespawn(tank: Tank, position: LocalPosition, velocity: Velocity, teleport: GhostTeleport): typeof Unchanged | undefined {
        if (this._tick < tank.respawnTick) return this.stopped(velocity);
        teleport.count++;
        position.x = tank.spawnXUnits;
        position.y = tank.spawnYUnits;
        tank.heading = tank.spawnHeading;
        tank.respawnTick = ALIVE;
        tank.protectedUntilTick = this._tick + (tank.playerNumber === NO_PLAYER ? this._botProtectionTicks : this._playerProtectionTicks);
        tank.nextFireTick = READY_TO_FIRE;
        tank.hitPoints = tankKindAt(this._config, tank.kind).hitPoints;
        tank.powerUpUntilTick = POWER_UP_OVER;
        this.markDrivenTankAlive();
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
        const actions = this._actions, kind = tankKindAt(this._config, tank.kind);
        const speedMultiplier = kind.moveSpeedMultiplier * moveSpeedMultiplierOf(activePowerUpOf(this._config, tank, this._tick));
        const turn = actionInputAxis(input, actions.turnRight, actions.turnLeft) * kind.turnSpeedMultiplier;
        const heading = wrappedHeading(snappedTo(tank.heading + turn * this._turnDirectionsPerTick, HEADING_STEP_DIRECTIONS));
        const distance = actionInputAxis(input, actions.forward, actions.back) * this._moveUnitsPerTick * speedMultiplier;
        if (heading === tank.heading && distance === STILL) return this.stopped(velocity);
        tank.heading = heading;
        const direction = directionIndexOf(heading), dx = snappedTo(directionXOf(direction) * distance, NETWORK_POSITION_STEP_UNITS);
        const dy = snappedTo(directionYOf(direction) * distance, NETWORK_POSITION_STEP_UNITS);
        const fromX = this._fromX = position.x, fromY = this._fromY = position.y;
        const x = this.resolvedX(fromX + dx, fromY, dx, halfX, halfY);
        const y = this.resolvedY(x, fromY + dy, dy, halfX, halfY);
        position.x = x;
        position.y = y;
        velocity.xUnitsPerSecond = (x - fromX) / this._tickSeconds;
        velocity.yUnitsPerSecond = (y - fromY) / this._tickSeconds;
        return undefined;
    }

    private resolvedX(x: number, y: number, dx: number, halfX: number, halfY: number): number {
        if (dx === STILL) return x;
        const blocks = this._blocks, block = blocks.blockOverlapping(x, y, halfX, halfY);
        const wallX = block === NO_BLOCK ? x : dx > STILL ? blocks.minXAt(block) - halfX : blocks.maxXAt(block) + halfX;
        let resolved = wallX;
        for (let other = 0; other < this._obstacleEntities.length; other++) {
            if (!this.isBlockedBy(other, wallX, y, halfX, halfY)) continue;
            const otherX = this._obstacleXs[other], otherHalfX = this._obstacleHalfXs[other];
            resolved = dx > STILL ? Math.min(resolved, otherX - otherHalfX - halfX) : Math.max(resolved, otherX + otherHalfX + halfX);
        }
        return resolved;
    }

    private resolvedY(x: number, y: number, dy: number, halfX: number, halfY: number): number {
        if (dy === STILL) return y;
        const blocks = this._blocks, block = blocks.blockOverlapping(x, y, halfX, halfY);
        const wallY = block === NO_BLOCK ? y : dy > STILL ? blocks.minYAt(block) - halfY : blocks.maxYAt(block) + halfY;
        let resolved = wallY;
        for (let other = 0; other < this._obstacleEntities.length; other++) {
            if (!this.isBlockedBy(other, x, wallY, halfX, halfY)) continue;
            const otherY = this._obstacleYs[other], otherHalfY = this._obstacleHalfYs[other];
            resolved = dy > STILL ? Math.min(resolved, otherY - otherHalfY - halfY) : Math.max(resolved, otherY + otherHalfY + halfY);
        }
        return resolved;
    }

    private isBlockedBy(other: number, x: number, y: number, halfX: number, halfY: number): boolean {
        if (!this._obstacleSeen[other] || !this._obstacleAlive[other]) return false;
        return this.overlaps(other, x, y, halfX, halfY) && !this.overlaps(other, this._fromX, this._fromY, halfX, halfY);
    }

    private overlaps(other: number, x: number, y: number, halfX: number, halfY: number): boolean {
        const otherX = this._obstacleXs[other], otherY = this._obstacleYs[other];
        const reachX = halfX + this._obstacleHalfXs[other], reachY = halfY + this._obstacleHalfYs[other];
        return Math.abs(x - otherX) < reachX && Math.abs(y - otherY) < reachY;
    }
}

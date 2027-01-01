import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, InterpolatedGhost, PredictedMotionSystem, PredictedSimulationGroup} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {HALF, MS_PER_SECOND} from "@jsengine/engine/math";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {NETWORK_POSITION_STEP_UNITS, NETWORK_TIMER_STEP_MS, Ship} from "./shipComponents";
import {SwarmArena} from "../arena/arena";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {isNetworked, isPlayPhase, simulationStepMs, snappedTo} from "../session";
import {shipLoadoutOf} from "../augments/shipLoadouts";

const FULL_DEFLECTION = 1;
const NO_EXTENT = 0;
const SHIP_ROWS = {read: {input: ActionInput}, write: {ship: Ship, position: LocalPosition}};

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
        const models = resources.get(SwarmConfig).shipModels;
        this._ships.stream(SHIP_ROWS).consume(({input, ship, position}) => {
            if (this._playing) this.move(input, models[ship.model]?.sprite, ship);
            position.x = ship.xUnits;
            position.y = ship.yUnits;
        });
    }

    private move(input: ReadonlyActionInput, outline: SpriteImage | undefined, ship: Ship): void {
        ship.invulnerableRemainingMs = Math.max(0, ship.invulnerableRemainingMs - this._stepMs);
        this.steer(input, outline, ship, shipLoadoutOf(this.world, ship.model).moveSpeedUnitsPerSecond);
        if (!this._snapsToNetworkSteps) return;
        ship.xUnits = snappedTo(ship.xUnits, NETWORK_POSITION_STEP_UNITS);
        ship.yUnits = snappedTo(ship.yUnits, NETWORK_POSITION_STEP_UNITS);
        ship.invulnerableRemainingMs = snappedTo(ship.invulnerableRemainingMs, NETWORK_TIMER_STEP_MS);
    }

    private steer(input: ReadonlyActionInput, outline: SpriteImage | undefined, ship: Ship, speedUnitsPerSecond: number): void {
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
        const limitX = Math.max(0, arena.halfWidthUnits - (outline?.widthUnits ?? NO_EXTENT) * HALF);
        const limitY = Math.max(0, arena.halfHeightUnits - (outline?.heightUnits ?? NO_EXTENT) * HALF);
        ship.xUnits = Math.min(limitX, Math.max(-limitX, ship.xUnits));
        ship.yUnits = Math.min(limitY, Math.max(-limitY, ship.yUnits));
    }
}

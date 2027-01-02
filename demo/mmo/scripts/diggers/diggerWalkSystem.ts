import {System, Unchanged} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, GhostOwner, InterpolatedGhost, NetworkSettings, positionQuantizeStepOf, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {MmoConfig} from "../../generated/resources";
import {LandTiles} from "../land/landTiles";
import {WornEffects} from "../crafting/craftComponents";
import {Strike} from "../jobs/jobComponents";
import {Digger, DiggerFacing, GroundTool} from "./diggerComponents";

const STILL = 0;
const FULL_PUSH = 1;
const WHOLE = 1;
const PERCENT = 100;
const NO_PERCENT = 0;
const WALK_ROWS = {read: {input: ActionInput, owner: GhostOwner}, write: {position: LocalPosition, tool: GroundTool}, optional: {strike: Strike, effects: WornEffects}};

export function facingAlong(x: number, y: number): DiggerFacing {
    if (Math.abs(x) >= Math.abs(y)) return x < STILL ? DiggerFacing.Left : DiggerFacing.Right;
    return y < STILL ? DiggerFacing.Up : DiggerFacing.Down;
}

function snappedTo(value: number, step: number): number {
    return step > STILL ? Math.round(value / step) * step : value;
}

export class DiggerWalkSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, GroundTool, GhostOwner, ActionInput, LocalPosition], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(MmoConfig);
        this.requireAnyForUpdate(this._diggers);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, tiles = resources.getOrCreate(LandTiles);
        if (!tiles.find(this.world)) return;
        const {unitsPerSecond, bodyRadiusUnits} = resources.get(MmoConfig).walk, step = positionQuantizeStepOf(resources.tryGet(NetworkSettings));
        const {tick} = resources.get(PredictionTick), actions = this._actions, unitsPerTick = unitsPerSecond * loopTiming.tickDeltaMs / MS_PER_SECOND;
        this._diggers.stream(WALK_ROWS).consume(({input, owner, position, tool, strike, effects}) => {
            if (strike !== undefined && tick < strike.standsUntilTick) return Unchanged;
            const pushX = actionInputAxis(input, actions.walkRight, actions.walkLeft), pushY = actionInputAxis(input, actions.walkDown, actions.walkUp);
            if (pushX === STILL && pushY === STILL) return Unchanged;
            const pace = unitsPerTick * (WHOLE + (effects?.pacePercent ?? NO_PERCENT) / PERCENT) / Math.max(FULL_PUSH, Math.hypot(pushX, pushY)), {x, y} = tiles.walk(position.x, position.y, pushX * pace, pushY * pace, bodyRadiusUnits, tiles.knownTo(this.world, owner.connectionId));
            tool.facing = facingAlong(pushX, pushY);
            const nextX = snappedTo(x, step), nextY = snappedTo(y, step);
            position.x = nextX;
            position.y = nextY;
            return undefined;
        });
    }
}

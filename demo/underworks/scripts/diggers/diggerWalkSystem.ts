import {System, Unchanged} from "@jsengine/engine/core";
import {ActionInput, actionInputAxis, InterpolatedGhost, NetworkSettings, positionQuantizeStepOf, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {UnderworksConfig} from "../../generated/resources";
import {CaveTiles} from "../cave/caveTiles";
import {Strike} from "../jobs/jobComponents";
import {Digger} from "./diggerComponents";

const STILL = 0;
const FULL_PUSH = 1;
const WALK_ROWS = {read: {input: ActionInput}, write: {position: LocalPosition}, optional: {strike: Strike}};

function snappedTo(value: number, step: number): number {
    return step > STILL ? Math.round(value / step) * step : value;
}

export class DiggerWalkSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, ActionInput, LocalPosition], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
        this.requireAnyForUpdate(this._diggers);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, tiles = resources.getOrCreate(CaveTiles);
        if (!tiles.find(this.world)) return;
        const {unitsPerSecond, bodyRadiusUnits} = resources.get(UnderworksConfig).walk, step = positionQuantizeStepOf(resources.tryGet(NetworkSettings));
        const {tick} = resources.get(PredictionTick), actions = this._actions, unitsPerTick = unitsPerSecond * loopTiming.tickDeltaMs / MS_PER_SECOND;
        this._diggers.stream(WALK_ROWS).consume(({input, position, strike}) => {
            if (strike !== undefined && tick < strike.standsUntilTick) return Unchanged;
            const pushX = actionInputAxis(input, actions.walkRight, actions.walkLeft), pushY = actionInputAxis(input, actions.walkDown, actions.walkUp);
            if (pushX === STILL && pushY === STILL) return Unchanged;
            const pace = unitsPerTick / Math.max(FULL_PUSH, Math.hypot(pushX, pushY)), {x, y} = tiles.walk(position.x, position.y, pushX * pace, pushY * pace, bodyRadiusUnits);
            const nextX = snappedTo(x, step), nextY = snappedTo(y, step);
            if (nextX === position.x && nextY === position.y) return Unchanged;
            position.x = nextX;
            position.y = nextY;
            return undefined;
        });
    }
}

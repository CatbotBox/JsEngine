import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputHeld, GhostOwner, InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {UnderworksConfig} from "../../generated/resources";
import {LandTiles} from "../land/landTiles";
import {Digger, DiggerFacing, GroundTool} from "./diggerComponents";
import {DiggerWalkSystem} from "./diggerWalkSystem";

const CLEARING_ROWS = {read: {input: ActionInput, owner: GhostOwner, position: LocalPosition}, write: {tool: GroundTool}};
export const ALONG: Readonly<Record<DiggerFacing, {readonly x: number, readonly y: number}>> = {
    [DiggerFacing.Down]: {x: 0, y: 1},
    [DiggerFacing.Up]: {x: 0, y: -1},
    [DiggerFacing.Left]: {x: -1, y: 0},
    [DiggerFacing.Right]: {x: 1, y: 0},
};

export class ClearingSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, GroundTool, GhostOwner, ActionInput, LocalPosition], [InterpolatedGhost]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [DiggerWalkSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
        this.requireAnyForUpdate(this._diggers);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources, loopTiming} = this.world, tiles = resources.getOrCreate(LandTiles), {tick} = resources.get(PredictionTick);
        if (!tiles.find(this.world)) return;
        const {reachUnits, cooldownMs} = resources.get(UnderworksConfig).clearing, cooldownTicks = Math.ceil(cooldownMs / loopTiming.tickDeltaMs);
        this._diggers.stream(CLEARING_ROWS).consume(({input, owner, position, tool}) => {
            if (!actionInputHeld(input, this._actions.clear) || tick < tool.readyTick) return Unchanged;
            const {x, y} = ALONG[tool.facing];
            if (!tiles.clear(this.world, position.x + x * reachUnits, position.y + y * reachUnits, tiles.knownTo(this.world, owner.connectionId))) return Unchanged;
            tool.readyTick = tick + cooldownTicks;
            return undefined;
        });
    }
}

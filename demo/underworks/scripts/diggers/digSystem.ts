import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ActionInput, actionInputHeld, GhostOwner, InterpolatedGhost, PredictedSimulationGroup, PredictionTick} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {UnderworksConfig} from "../../generated/resources";
import {CaveTiles} from "../cave/caveTiles";
import {Digger, DiggerFacing, DiggerPick} from "./diggerComponents";
import {DiggerWalkSystem} from "./diggerWalkSystem";

const DIG_ROWS = {read: {input: ActionInput, owner: GhostOwner, position: LocalPosition}, write: {pick: DiggerPick}};
const ALONG: Readonly<Record<DiggerFacing, {readonly x: number, readonly y: number}>> = {
    [DiggerFacing.Down]: {x: 0, y: 1},
    [DiggerFacing.Up]: {x: 0, y: -1},
    [DiggerFacing.Left]: {x: -1, y: 0},
    [DiggerFacing.Right]: {x: 1, y: 0},
};

export class DigSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, DiggerPick, GhostOwner, ActionInput, LocalPosition], [InterpolatedGhost]);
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
        const {resources, loopTiming} = this.world, tiles = resources.getOrCreate(CaveTiles), {tick} = resources.get(PredictionTick);
        if (!tiles.find(this.world)) return;
        const {reachUnits, cooldownMs, leaves} = resources.get(UnderworksConfig).dig, cooldownTicks = Math.ceil(cooldownMs / loopTiming.tickDeltaMs);
        this._diggers.stream(DIG_ROWS).consume(({input, owner, position, pick}) => {
            if (!actionInputHeld(input, this._actions.dig) || tick < pick.readyTick) return Unchanged;
            const {x, y} = ALONG[pick.facing];
            if (!tiles.dig(this.world, position.x + x * reachUnits, position.y + y * reachUnits, leaves, tiles.knownTo(this.world, owner.connectionId))) return Unchanged;
            pick.readyTick = tick + cooldownTicks;
            return undefined;
        });
    }
}

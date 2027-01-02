import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {resolveInputAction} from "../input/inputActionResolution";
import type {InputAction} from "../input/input";
import {Vec} from "../math/types/vec";
import {ActionInput, actionInputHeld} from "../network/actionInput";
import {InterpolatedGhost} from "../network/interpolatedGhost";
import {PredictedSimulationGroup} from "../network/predictedSimulationGroup";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {InteractionRules} from "./interactionRules";
import {InteractionSpot} from "./interactionSpot";
import {Interactor} from "./interactor";
import {DepthUse, nearestSpots} from "./nearestSpot";
import type {SpotPlace} from "./nearestSpot";

interface PlacedSpot extends SpotPlace {
    readonly entity: Entity;
}

const SPOT_ROWS = {read: {spot: InteractionSpot, place: LocalToWorld}};
const WITH_ENTITIES = {includeEntity: true} as const;
const INTERACTOR_ROWS = {read: {input: ActionInput, position: LocalPosition}, write: {interactor: Interactor}};

export class InteractionSystem extends System {
    private readonly _spots = this.createEntityQuery([InteractionSpot, LocalToWorld]);
    private readonly _interactors = this.createEntityQuery([Interactor, ActionInput, LocalPosition], [InterpolatedGhost]);
    private readonly _actions = new Map<string, InputAction>();
    private readonly _placed: PlacedSpot[] = [];

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._interactors);
    }

    public onUpdate(): void {
        const placed = this._placed, rules = this.world.resources.getOrCreate(InteractionRules);
        placed.length = 0;
        this._spots.stream(SPOT_ROWS, WITH_ENTITIES).consume(({entity, spot: {tool, exceptTool, reachUnits}, place}) => {
            placed.push({entity, x: Vec.x(place.position), y: Vec.y(place.position), z: Vec.z(place.position), tool, exceptTool, reachUnits});
        });
        this._interactors.stream(INTERACTOR_ROWS, WITH_ENTITIES).consume(({entity: person, input, position, interactor}) => {
            const isHeld = actionInputHeld(input, this.actionNamed(interactor.inputAction));
            const {x, y, z} = position, depth = interactor.countsDepth ? DepthUse.Counted : DepthUse.Ignored;
            const {fitting, forOtherTool} = nearestSpots(placed, {x, y, z, tool: interactor.tool, depth}, ({entity}) => rules.allow(person, entity));
            interactor.isPressed = isHeld && !interactor.wasHeld;
            interactor.wasHeld = isHeld;
            interactor.spot = fitting?.entity ?? NULL_ENTITY;
            interactor.spotForOtherTool = forOtherTool?.entity ?? NULL_ENTITY;
        });
    }

    private actionNamed(name: string): InputAction {
        const known = this._actions.get(name);
        if (known !== undefined) return known;
        const action = resolveInputAction(this.world, name);
        this._actions.set(name, action);
        return action;
    }
}

export const INTERACTION_SYSTEMS: readonly SystemCtor<System>[] = [InteractionSystem];

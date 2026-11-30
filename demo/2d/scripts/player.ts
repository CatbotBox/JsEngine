import {System} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityQuery} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {InputAction, ResolvedInputActions} from "@jsengine/engine/input";
import {LocalPosition} from "@jsengine/engine/translation";
import {Player} from "./components";
import {Demo2dConfig} from "./config";
import {INCLUDING_DISABLED} from "./worldAccess";

const PLAYER_MOVEMENT_PRIORITY = -10;
const NO_STEP = 0;

const PlayerMovementAction = {
    MovePlayerUp: "movePlayerUp",
    MovePlayerDown: "movePlayerDown",
    MovePlayerLeft: "movePlayerLeft",
    MovePlayerRight: "movePlayerRight",
} as const;

function translate<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, dx: number, dy: number): void {
    query.stream({write: {position: LocalPosition}}, INCLUDING_DISABLED).consume(({position}) => {
        if (dx !== NO_STEP) position.x += dx;
        if (dy !== NO_STEP) position.y += dy;
    });
}

function pressedWithoutKeyDown(input: Input, action: InputAction): boolean {
    if (!input.actionPressed(action)) return false;
    for (const event of input.events) if (event.type === "keyDown" && input.isActionEvent(event, action)) return false;
    return true;
}

export class Demo2dPlayerMovementSystem extends System {
    private _players = this.createEntityQuery([Player, LocalPosition]);
    private _actions!: ResolvedInputActions<typeof PlayerMovementAction>;

    override priority(): number {
        return PLAYER_MOVEMENT_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo2dConfig);
        this._actions = resolveInputActions(this.world, PlayerMovementAction);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        const config = this.world.resources.get(Demo2dConfig);
        for (const event of input.events) {
            if (event.type !== "keyDown") continue;
            if (input.isActionEvent(event, actions.MovePlayerUp)) translate(this._players, NO_STEP, -config.playerStepYUnits);
            if (input.isActionEvent(event, actions.MovePlayerDown)) translate(this._players, NO_STEP, config.playerStepYUnits);
            if (input.isActionEvent(event, actions.MovePlayerLeft)) translate(this._players, -config.playerStepXUnits, NO_STEP);
            if (input.isActionEvent(event, actions.MovePlayerRight)) translate(this._players, config.playerStepXUnits, NO_STEP);
        }
        if (pressedWithoutKeyDown(input, actions.MovePlayerUp)) translate(this._players, NO_STEP, -config.playerStepYUnits);
        if (pressedWithoutKeyDown(input, actions.MovePlayerDown)) translate(this._players, NO_STEP, config.playerStepYUnits);
        if (pressedWithoutKeyDown(input, actions.MovePlayerLeft)) translate(this._players, -config.playerStepXUnits, NO_STEP);
        if (pressedWithoutKeyDown(input, actions.MovePlayerRight)) translate(this._players, config.playerStepXUnits, NO_STEP);
    }
}

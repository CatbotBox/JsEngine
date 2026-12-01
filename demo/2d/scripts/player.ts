import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityQuery} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, Input} from "@jsengine/engine/input";
import {LocalPosition} from "@jsengine/engine/translation";
import {Player} from "./components";
import {Demo2dConfig} from "./config";
import {INCLUDING_DISABLED} from "./worldAccess";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const PLAYER_MOVEMENT_PRIORITY = -10;
const NO_STEP = 0;

function translate<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, dx: number, dy: number): void {
    query.stream({write: {position: LocalPosition}}, INCLUDING_DISABLED).consume(({position}) => {
        if (dx !== NO_STEP) position.x += dx;
        if (dy !== NO_STEP) position.y += dy;
    });
}

export class Demo2dPlayerMovementSystem extends System {
    private _players = this.createEntityQuery([Player, LocalPosition]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return PLAYER_MOVEMENT_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo2dConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        const config = this.world.resources.get(Demo2dConfig);
        for (const event of input.events) {
            if (event.type !== "keyDown") continue;
            if (input.isActionEvent(event, actions.movePlayerUp)) translate(this._players, NO_STEP, -config.playerStepYUnits);
            if (input.isActionEvent(event, actions.movePlayerDown)) translate(this._players, NO_STEP, config.playerStepYUnits);
            if (input.isActionEvent(event, actions.movePlayerLeft)) translate(this._players, -config.playerStepXUnits, NO_STEP);
            if (input.isActionEvent(event, actions.movePlayerRight)) translate(this._players, config.playerStepXUnits, NO_STEP);
        }
        if (actionStepWithoutKeyDown(this.world, actions.movePlayerUp)) translate(this._players, NO_STEP, -config.playerStepYUnits);
        if (actionStepWithoutKeyDown(this.world, actions.movePlayerDown)) translate(this._players, NO_STEP, config.playerStepYUnits);
        if (actionStepWithoutKeyDown(this.world, actions.movePlayerLeft)) translate(this._players, -config.playerStepXUnits, NO_STEP);
        if (actionStepWithoutKeyDown(this.world, actions.movePlayerRight)) translate(this._players, config.playerStepXUnits, NO_STEP);
    }
}

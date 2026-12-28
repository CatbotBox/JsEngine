import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {ActionInput, ActionInputSystem, GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, writeActionInputValue} from "@jsengine/engine/network";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {NO_PLAYER, Tank} from "./components";

const PRESSED = 1;
const PLAYER_ROWS = {read: {tank: Tank, owner: GhostOwner}, write: {input: ActionInput}};

export class TouchAutoFireSystem extends System {
    private _tanks = this.createEntityQuery([Tank, ActionInput, GhostOwner]);
    private _actions!: ProjectInputActions;
    private _localOwner = NO_GHOST_OWNER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ActionInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._tanks);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (lastInputDeviceOf(this.world) !== InputDevice.Touch) return;
        this._localOwner = localGhostOwnerOf(this.world);
        this._tanks.stream(PLAYER_ROWS).consume(({tank, owner, input}) => {
            if (tank.playerNumber === NO_PLAYER || owner.connectionId !== this._localOwner) return Unchanged;
            return writeActionInputValue(input, this._actions.fire, PRESSED) ? undefined : Unchanged;
        });
    }
}

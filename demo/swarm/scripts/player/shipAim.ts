import {actionInputAxis, actionInputHeld} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import type {ProjectInputActions} from "../../generated/inputActions";
import type {Ship, ShipCommand} from "./shipComponents";

const NO_AIM = 0;

export interface ShipAim {
    right: number;
    down: number;
}

export function isAiming(aim: ShipAim): boolean {
    return aim.right !== NO_AIM || aim.down !== NO_AIM;
}

export function shipAimInto(out: ShipAim, input: ReadonlyActionInput, actions: ProjectInputActions, command: Readonly<Pick<ShipCommand, "aimXUnits" | "aimYUnits">>, ship: Readonly<Pick<Ship, "xUnits" | "yUnits">>): ShipAim {
    const aimsWithKeys = actionInputHeld(input, actions.fireRight) || actionInputHeld(input, actions.fireLeft)
        || actionInputHeld(input, actions.fireDown) || actionInputHeld(input, actions.fireUp);
    out.right = aimsWithKeys ? actionInputAxis(input, actions.fireRight, actions.fireLeft) : NO_AIM;
    out.down = aimsWithKeys ? actionInputAxis(input, actions.fireDown, actions.fireUp) : NO_AIM;
    if (actionInputHeld(input, actions.fireAtPointer)) {
        out.right = command.aimXUnits - ship.xUnits;
        out.down = command.aimYUnits - ship.yUnits;
    }
    return out;
}

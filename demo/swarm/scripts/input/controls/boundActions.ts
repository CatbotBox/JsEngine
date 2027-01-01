import {Resource} from "@jsengine/engine/core";
import {InputMapAction} from "@jsengine/engine/input";
import type {GamepadButton, Key} from "@jsengine/engine/input";
import type {ControlHints} from "../../../generated/resources";
import {projectInputActionNames} from "../../../generated/inputActions";
import {ControlDevice, padButtonOf, padCodeOf} from "./controlCodes";
import type {ControlCode} from "./controlCodes";
import {actionUsing, currentCode, NO_CONTROL_CHANGES} from "./controlChanges";
import type {ControlChanges, ShippedCodes} from "./controlChanges";

export const REBINDABLE_ACTIONS: ReadonlySet<string> = new Set([
    projectInputActionNames.moveUp, projectInputActionNames.moveDown, projectInputActionNames.moveLeft, projectInputActionNames.moveRight,
    projectInputActionNames.fireUp, projectInputActionNames.fireDown, projectInputActionNames.fireLeft, projectInputActionNames.fireRight,
    projectInputActionNames.bomb, projectInputActionNames.pause,
    projectInputActionNames.chooseFirstAugment, projectInputActionNames.chooseSecondAugment, projectInputActionNames.chooseThirdAugment,
    projectInputActionNames.reroll, projectInputActionNames.skipAugment,
]);
const RESTART_SENSITIVE_ACTIONS: readonly string[] = [
    projectInputActionNames.moveUp, projectInputActionNames.moveDown, projectInputActionNames.moveLeft, projectInputActionNames.moveRight,
    projectInputActionNames.fireUp, projectInputActionNames.fireDown, projectInputActionNames.fireLeft, projectInputActionNames.fireRight,
    projectInputActionNames.bomb,
];
const FIRST_ALIAS = 1;
const NO_ACTIONS: readonly InputMapAction[] = [];
const NO_SHIPPED_CODES: ShippedCodes = new Map();
const NO_CODE: ControlCode = "";
const NO_CODES: readonly ControlCode[] = [];

export class SwarmControls extends Resource {
    public shippedActions: readonly InputMapAction[] = NO_ACTIONS;
    public appliedActions: readonly InputMapAction[] | undefined = undefined;
    public readonly shippedCodes: Record<ControlDevice, ShippedCodes> = {[ControlDevice.Key]: NO_SHIPPED_CODES, [ControlDevice.Pad]: NO_SHIPPED_CODES};
    public readonly changes: Record<ControlDevice, ControlChanges> = {[ControlDevice.Key]: NO_CONTROL_CHANGES, [ControlDevice.Pad]: NO_CONTROL_CHANGES};
    public revision = 0;
    public shownHints: ControlHints | undefined = undefined;
    public shownHintsBase: ControlHints | undefined = undefined;
    public shownHintsOfferQuitting = false;
}

export function shippedActionCodes(action: InputMapAction, device: ControlDevice): readonly ControlCode[] {
    return device === ControlDevice.Key ? action.keys : action.gamepadButtons.map(padCodeOf);
}

function actionCodes(controls: SwarmControls, action: InputMapAction, device: ControlDevice): ControlCode[] {
    const shipped = shippedActionCodes(action, device);
    if (!REBINDABLE_ACTIONS.has(action.name)) return [...shipped];
    const primary = currentCode(controls.shippedCodes[device], controls.changes[device], action.name);
    const kept = action.name === projectInputActionNames.pause ? shipped : shipped.slice(FIRST_ALIAS);
    const free = kept.filter(code => actionUsing(controls.shippedCodes[device], controls.changes[device], code, action.name) === undefined);
    return [...new Set(primary === undefined ? free : [primary, ...free])];
}

export function reboundAction(controls: SwarmControls, shipped: InputMapAction): InputMapAction {
    if (!REBINDABLE_ACTIONS.has(shipped.name)) return shipped;
    const action = Object.assign(new InputMapAction(), shipped);
    action.keys = actionCodes(controls, shipped, ControlDevice.Key) as Key[];
    action.gamepadButtons = actionCodes(controls, shipped, ControlDevice.Pad).map(padButtonOf);
    return action;
}

export function controlCodeOf(controls: SwarmControls, device: ControlDevice, action: string): ControlCode | undefined {
    return currentCode(controls.shippedCodes[device], controls.changes[device], action);
}

export function controlCodesOf(controls: SwarmControls, device: ControlDevice, action: string): readonly ControlCode[] {
    const shipped = controls.shippedActions.find(each => each.name === action);
    return shipped === undefined ? NO_CODES : actionCodes(controls, shipped, device);
}

export function shippedControlCodesOf(controls: SwarmControls, device: ControlDevice, action: string): readonly ControlCode[] {
    const shipped = controls.shippedActions.find(each => each.name === action);
    return shipped === undefined ? NO_CODES : shippedActionCodes(shipped, device);
}

export function padButtonFor(controls: SwarmControls, action: string): GamepadButton | undefined {
    const code = controlCodeOf(controls, ControlDevice.Pad, action);
    return code === undefined ? undefined : padButtonOf(code);
}

export function reboundPadButton(controls: SwarmControls, shippedButton: GamepadButton): GamepadButton {
    for (const [action, code] of controls.shippedCodes[ControlDevice.Pad]) if (code === padCodeOf(shippedButton)) return padButtonFor(controls, action) ?? shippedButton;
    return shippedButton;
}

export function restartSharesPlayKey(controls: SwarmControls): boolean {
    const restartKeys = shippedControlCodesOf(controls, ControlDevice.Key, projectInputActionNames.restart);
    return RESTART_SENSITIVE_ACTIONS.some(action => restartKeys.includes(controlCodeOf(controls, ControlDevice.Key, action) ?? NO_CODE));
}

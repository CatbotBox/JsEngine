import type {World} from "@jsengine/engine/core";
import {quittingOffered} from "@jsengine/engine/hostWindow";
import {Key} from "@jsengine/engine/input";
import {ControlHints, HintText, SwarmConfig} from "../../../generated/resources";
import {projectInputActionNames} from "../../../generated/inputActions";
import {controlCodeOf, controlCodesOf, shippedControlCodesOf} from "./boundActions";
import type {SwarmControls} from "./boundActions";
import {ControlDevice, controlLabelOf} from "./controlCodes";
import type {ControlCode} from "./controlCodes";
import {swarmControlsOf} from "./swarmControls";

type HintName = keyof ControlHints;

const ALIAS_SEPARATOR = "/";
const LIST_SEPARATOR = " ";
const RUN_TOGETHER = "";
const NO_LABEL = "-";
const NO_HINT = new HintText();
const ARROW_KEYS = [Key.Up, Key.Left, Key.Down, Key.Right].join(LIST_SEPARATOR);
const ARROW_KEYS_LABEL = "ARROWS";
const LETTER_OR_DIGIT = /^[A-Z0-9]$/;
const MOVE_ACTIONS: readonly string[] = [projectInputActionNames.moveUp, projectInputActionNames.moveLeft, projectInputActionNames.moveDown, projectInputActionNames.moveRight];
const FIRE_ACTIONS: readonly string[] = [projectInputActionNames.fireUp, projectInputActionNames.fireLeft, projectInputActionNames.fireDown, projectInputActionNames.fireRight];
const AUGMENT_ACTIONS: readonly string[] = [
    projectInputActionNames.chooseFirstAugment, projectInputActionNames.chooseSecondAugment, projectInputActionNames.chooseThirdAugment,
    projectInputActionNames.reroll, projectInputActionNames.skipAugment,
];
const SINGLE_ACTION_HINTS: readonly (readonly [HintName, string])[] = [
    ["bomb", projectInputActionNames.bomb],
    ["firstAugment", projectInputActionNames.chooseFirstAugment],
    ["secondAugment", projectInputActionNames.chooseSecondAugment],
    ["thirdAugment", projectInputActionNames.chooseThirdAugment],
    ["reroll", projectInputActionNames.reroll],
    ["skip", projectInputActionNames.skipAugment],
];

function isRebound(controls: SwarmControls, device: ControlDevice, action: string): boolean {
    return controlCodesOf(controls, device, action).join() !== shippedControlCodesOf(controls, device, action).join();
}

function primaryLabel(controls: SwarmControls, device: ControlDevice, action: string): string {
    const code = controlCodeOf(controls, device, action);
    return code === undefined ? NO_LABEL : controlLabelOf(device, code);
}

function directionLabel(controls: SwarmControls, actions: readonly string[]): string {
    const codes = actions.map(action => controlCodeOf(controls, ControlDevice.Key, action));
    if (codes.join(LIST_SEPARATOR) === ARROW_KEYS) return ARROW_KEYS_LABEL;
    const labels = actions.map(action => primaryLabel(controls, ControlDevice.Key, action));
    return labels.join(labels.every(label => LETTER_OR_DIGIT.test(label)) ? RUN_TOGETHER : LIST_SEPARATOR);
}

function withText(hint: HintText, device: ControlDevice, text: string): HintText {
    const changed = Object.assign(new HintText(), hint);
    if (device === ControlDevice.Key) changed.keys = text;
    else changed.pad = text;
    return changed;
}

function changeDeviceHints(hints: ControlHints, controls: SwarmControls, device: ControlDevice): void {
    const anyRebound = (actions: readonly string[]) => actions.some(action => isRebound(controls, device, action));
    for (const [name, action] of SINGLE_ACTION_HINTS) if (anyRebound([action])) hints[name] = withText(hints[name], device, controlLabelsOf(controls, device, action));
    if (anyRebound(AUGMENT_ACTIONS)) hints.augmentKeys = withText(hints.augmentKeys, device, AUGMENT_ACTIONS.map(action => primaryLabel(controls, device, action)).join(LIST_SEPARATOR));
    if (!anyRebound([projectInputActionNames.pause])) return;
    hints.pause = withText(hints.pause, device, primaryLabel(controls, device, projectInputActionNames.pause));
    hints.quitFromTitle = withText(hints.quitFromTitle, device, device === ControlDevice.Key ? hints.quitFromTitleApart.keys : hints.quitFromTitleApart.pad);
}

function reboundHints(base: ControlHints, controls: SwarmControls, offersQuitting: boolean): ControlHints {
    const hints = Object.assign(new ControlHints(), base);
    changeDeviceHints(hints, controls, ControlDevice.Key);
    changeDeviceHints(hints, controls, ControlDevice.Pad);
    if (MOVE_ACTIONS.some(action => isRebound(controls, ControlDevice.Key, action))) hints.move = withText(hints.move, ControlDevice.Key, directionLabel(controls, MOVE_ACTIONS));
    if (FIRE_ACTIONS.some(action => isRebound(controls, ControlDevice.Key, action))) hints.fire = withText(hints.fire, ControlDevice.Key, directionLabel(controls, FIRE_ACTIONS));
    if (!offersQuitting) hints.quit = hints.quitFromTitle = NO_HINT;
    return hints;
}

export function controlLabelsOf(controls: SwarmControls, device: ControlDevice, action: string): string {
    if (action === projectInputActionNames.pause) return primaryLabel(controls, device, action);
    const codes: readonly ControlCode[] = controlCodesOf(controls, device, action);
    return codes.length === 0 ? NO_LABEL : codes.map(code => controlLabelOf(device, code)).join(ALIAS_SEPARATOR);
}

export function controlHintsOf(world: World): ControlHints {
    const base = world.resources.get(SwarmConfig).hud.hints, controls = swarmControlsOf(world), offersQuitting = quittingOffered(world);
    if (controls.shownHints === undefined || controls.shownHintsBase !== base || controls.shownHintsOfferQuitting !== offersQuitting) {
        controls.shownHints = reboundHints(base, controls, offersQuitting);
        controls.shownHintsBase = base;
        controls.shownHintsOfferQuitting = offersQuitting;
    }
    return controls.shownHints;
}

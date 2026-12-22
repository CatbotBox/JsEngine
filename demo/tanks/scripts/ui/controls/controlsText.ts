import type {InputMapAction} from "@jsengine/engine/input";
import {InputDevice} from "@jsengine/engine/input";
import type {ControlsConfig, ControlsLabels, TanksControlHints} from "../../../generated/config";
import {projectInputActionNames} from "../../../generated/inputActions";
import {hintTextFor} from "../../hud/controlHints";

const LINE_SEPARATOR = "\n";
const PAIR_SEPARATOR = "/";
const BINDING_SEPARATOR = ", ";
const FIRST_LETTER = 0;
const AFTER_FIRST_LETTER = 1;

function keysOf(actions: readonly InputMapAction[], name: string): readonly string[] {
    const action = actions.find(candidate => candidate.name === name);
    if (action === undefined) throw new Error(`The input map has no action "${name}" to list in the controls`);
    return action.keys.map(key => key.charAt(FIRST_LETTER).toUpperCase() + key.slice(AFTER_FIRST_LETTER));
}

export function keyPairsText(actions: readonly InputMapAction[], first: string, second: string): string {
    const firstKeys = keysOf(actions, first), secondKeys = keysOf(actions, second);
    return Array.from({length: Math.max(firstKeys.length, secondKeys.length)}, (_, index) =>
        [firstKeys[index], secondKeys[index]].filter(key => key !== undefined).join(PAIR_SEPARATOR)).join(BINDING_SEPARATOR);
}

function linesOf(rows: Readonly<ControlsLabels>): string {
    return [rows.drive, rows.turn, rows.fire, rows.pause, rows.choose, rows.adjust, rows.select, rows.back].join(LINE_SEPARATOR);
}

export function controlsLabelsText(config: ControlsConfig): string {
    return linesOf(config.labels);
}

export function controlsBindingsText(hints: TanksControlHints, actions: readonly InputMapAction[], device: InputDevice): string {
    const names = projectInputActionNames, move = hintTextFor(hints.move, device), onKeys = device === InputDevice.Keyboard;
    return linesOf({
        drive: onKeys ? keyPairsText(actions, names.forward, names.back) : move,
        turn: onKeys ? keyPairsText(actions, names.turnLeft, names.turnRight) : move,
        fire: hintTextFor(hints.fire, device),
        pause: hintTextFor(hints.pause, device),
        choose: hintTextFor(hints.choose, device),
        adjust: hintTextFor(hints.adjust, device),
        select: hintTextFor(hints.select, device),
        back: hintTextFor(hints.back, device),
    });
}

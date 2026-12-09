import type {InputMap, InputMapAction, Key} from "@jsengine/engine/input";
import {formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {KeyLabel, TanksHudConfig} from "../../generated/config";
import {projectInputActionNames} from "../../generated/inputActions";

const SINGLE_CHARACTER = 1;
const FIRST_CHARACTER = 0;
const NO_LABEL = "";
const ALTERNATIVES_SEPARATOR = "/";
const MOVE_ACTION_NAMES = [projectInputActionNames.forward, projectInputActionNames.turnLeft, projectInputActionNames.back, projectInputActionNames.turnRight];

function labelOf(key: Key, labels: readonly KeyLabel[]): string {
    const named = labels.find(label => label.key === key);
    if (named !== undefined) return named.label;
    return key.length === SINGLE_CHARACTER ? key.toUpperCase() : key.charAt(FIRST_CHARACTER).toUpperCase() + key.slice(SINGLE_CHARACTER);
}

function joinedLabels(labels: readonly string[]): string {
    if (labels.every(label => label.length === SINGLE_CHARACTER)) return labels.join(NO_LABEL);
    return [...new Set(labels)].join(ALTERNATIVES_SEPARATOR);
}

function bindingCountOf(actions: readonly InputMapAction[]): number {
    return Math.max(...actions.map(action => action.keys.length));
}

function keysLabel(actions: readonly InputMapAction[], labels: readonly KeyLabel[]): string {
    const slots: string[] = [];
    for (let slot = 0; slot < bindingCountOf(actions); slot++) {
        const slotLabels = actions.filter(action => slot < action.keys.length).map(action => labelOf(action.keys[slot], labels));
        slots.push(joinedLabels(slotLabels));
    }
    return slots.join(ALTERNATIVES_SEPARATOR);
}

function actionsNamed(map: InputMap, names: readonly string[]): InputMapAction[] {
    return map.actions.filter(action => names.includes(action.name));
}

export function controlValuesOf(map: InputMap, hud: TanksHudConfig): HudValues {
    const labels = hud.keyLabels;
    return {
        move: keysLabel(MOVE_ACTION_NAMES.map(name => actionsNamed(map, [name])).flat(), labels),
        fire: keysLabel(actionsNamed(map, [projectInputActionNames.fire]), labels),
        pause: keysLabel(actionsNamed(map, [projectInputActionNames.pause]), labels),
    };
}

export function controlsTextOf(map: InputMap, hud: TanksHudConfig): string {
    return formatHudText(hud.controlsFormat, controlValuesOf(map, hud));
}

import type {World} from "@jsengine/engine/core";
import {InputMap} from "@jsengine/engine/input";
import {saveDataOf} from "@jsengine/engine/saveData";
import {CONTROLS_DOCUMENT} from "../../progress/saveDocuments";
import {REBINDABLE_ACTIONS, reboundAction, shippedActionCodes, SwarmControls} from "./boundActions";
import {CONTROL_DEVICES} from "./controlCodes";
import type {ControlCode, ControlDevice} from "./controlCodes";
import {assignedControl, AssignmentResult, fittingChanges, NO_CONTROL_CHANGES} from "./controlChanges";
import type {ControlAssignment, ControlChanges} from "./controlChanges";

const PRIMARY = 0;

function applyChanges(world: World, controls: SwarmControls): void {
    const map = world.resources.get(InputMap), changed = CONTROL_DEVICES.some(device => controls.changes[device].size > 0);
    map.actions = changed ? controls.shippedActions.map(action => reboundAction(controls, action)) : [...controls.shippedActions];
    controls.appliedActions = map.actions;
    controls.shownHints = undefined;
    controls.revision++;
}

function useChanges(world: World, controls: SwarmControls, changesOf: (device: ControlDevice) => ControlChanges): void {
    for (const device of CONTROL_DEVICES) {
        controls.changes[device] = fittingChanges(device, controls.shippedCodes[device], changesOf(device), (action, code) =>
            console.warn(`Swarm ignores the saved ${device} "${code}" for "${action}": it cannot be bound there`));
    }
    applyChanges(world, controls);
}

export function swarmControlsOf(world: World): SwarmControls {
    const controls = world.resources.getOrCreate(SwarmControls), actions = world.resources.tryGet(InputMap)?.actions;
    if (actions === undefined || actions === controls.appliedActions) return controls;
    controls.shippedActions = actions;
    for (const device of CONTROL_DEVICES) {
        controls.shippedCodes[device] = new Map(actions.filter(action => REBINDABLE_ACTIONS.has(action.name)).map(action => [action.name, shippedActionCodes(action, device)[PRIMARY]]));
    }
    useChanges(world, controls, device => controls.changes[device]);
    return controls;
}

export function loadSwarmControls(world: World): void {
    if (world.resources.tryGet(InputMap) === undefined) return;
    const saved = saveDataOf(world).load(CONTROLS_DOCUMENT);
    useChanges(world, swarmControlsOf(world), device => saved[device]);
}

export function assignSwarmControl(world: World, device: ControlDevice, action: string, code: ControlCode): ControlAssignment {
    const controls = swarmControlsOf(world);
    const assignment = assignedControl(device, controls.shippedCodes[device], controls.changes[device], action, code);
    if (assignment.result !== AssignmentResult.Assigned && assignment.result !== AssignmentResult.Swapped) return assignment;
    controls.changes[device] = assignment.changes;
    applyChanges(world, controls);
    saveDataOf(world).save(CONTROLS_DOCUMENT, controls.changes);
    return assignment;
}

export function resetSwarmControls(world: World): void {
    const controls = swarmControlsOf(world);
    for (const device of CONTROL_DEVICES) controls.changes[device] = NO_CONTROL_CHANGES;
    applyChanges(world, controls);
    saveDataOf(world).remove(CONTROLS_DOCUMENT);
}

import {blueprintJsonText, migrateBlueprintJson} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintState} from "./blueprintGraphJson";

export const USER_PATH = "blueprints/spawner.blueprint.json";
export const SECOND_USER_PATH = "blueprints/launcher.blueprint.json";

export function moverUserState(): BlueprintState {
    return migrateBlueprintJson({
        format: "jsengine-blueprint",
        version: 1,
        component: {name: "Spawner", category: "Blueprints", requires: [], includeDisabled: false},
        variables: [],
        settings: {after: ["MoverSystem", "InputSystem"], before: [], roles: "ClientAndServer", predicted: false},
        nodes: [
            {id: "tick", type: "event.tick", at: [0, 0], values: {}},
            {id: "add", type: "math.add", at: [0, 160], values: {a: 2}},
            {id: "self", type: "entity.self", at: [0, 640], values: {}},
            {id: "raiseScored", type: "event.raise", at: [240, 0], values: {event: "Mover.scored", points: 1}},
            {id: "raiseOwn", type: "event.raise", at: [480, 0], values: {event: "Spawner.scored", points: 2}},
            {id: "readAmount", type: "field.get", at: [0, 320], values: {field: "Mover.amount"}},
            {id: "hasMover", type: "entity.hasComponent", at: [240, 320], values: {component: "Mover"}},
            {id: "hasStarted", type: "entity.hasComponent", at: [480, 320], values: {component: "MoverStarted"}},
            {id: "spawned", type: "event.custom", at: [0, 480], values: {event: "scored", parameters: [{name: "points", type: "number"}]}},
        ],
        links: [
            ["tick.then", "raiseScored.in"], ["self.entity", "raiseScored.entity"], ["add.result", "raiseScored.points"],
            ["raiseScored.then", "raiseOwn.in"], ["self.entity", "raiseOwn.entity"], ["add.result", "raiseOwn.points"], ["self.entity", "hasMover.entity"],
        ],
        functions: [{
            name: "fire",
            exported: false,
            inputs: [{name: "points", type: "number"}],
            outputs: [],
            nodes: [
                {id: "fireEntry", type: "function.entry", at: [0, 800], values: {}},
                {id: "raiseInFunction", type: "event.raise", at: [240, 800], values: {event: "Mover.scored"}},
                {id: "fireSelf", type: "entity.self", at: [0, 960], values: {}},
            ],
            links: [["fireEntry.then", "raiseInFunction.in"], ["fireSelf.entity", "raiseInFunction.entity"], ["fireEntry.points", "raiseInFunction.points"]],
        }],
    });
}

export function moverUserText(): string {
    return blueprintJsonText(moverUserState());
}

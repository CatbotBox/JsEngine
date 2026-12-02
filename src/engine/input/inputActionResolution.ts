import type {World} from "../core/world";
import {Input} from "./input";
import type {InputAction} from "./input";
import {INPUT_MAP_RESOURCE_NAME, InputMap} from "./inputMap";

export type InputActionNames = Readonly<Record<string, string>>;

export type ResolvedInputActions<T extends InputActionNames> = {readonly [K in keyof T]: InputAction};

function inputBoundToMap(world: World, names: readonly string[]): Input {
    const map = world.resources.tryGet(InputMap);
    if (map === undefined) {
        throw new Error(`This world has no ${INPUT_MAP_RESOURCE_NAME} resource to resolve the input actions ${names.map(name => JSON.stringify(name)).join(", ")} from: `
            + `list {"type": "${INPUT_MAP_RESOURCE_NAME}", "path": "assets/input.asset.json"} under "resources" in jsengine.project.json, or insert an ${INPUT_MAP_RESOURCE_NAME}`);
    }
    const input = world.resources.getOrCreate(Input);
    input.useInputMap(map);
    return input;
}

export function resolveInputAction(world: World, name: string): InputAction {
    return inputBoundToMap(world, [name]).action(name);
}

export function resolveInputActions<T extends InputActionNames>(world: World, names: T): ResolvedInputActions<T> {
    const input = inputBoundToMap(world, Object.values(names));
    const resolved: Partial<Record<keyof T, InputAction>> = {};
    for (const key of Object.keys(names) as (keyof T & string)[]) resolved[key] = input.action(names[key]);
    return resolved as ResolvedInputActions<T>;
}

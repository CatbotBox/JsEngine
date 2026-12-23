import type {Entity} from "../../engine/core";
import type {SceneJsonObject} from "../../engine/scene";
import type {EditorFieldEdit} from "../editorProtocol";
import type {EditorRequester} from "./undoStack";

export const TRANSFORM_TYPE_NAMES: readonly string[] = ["LocalPosition", "LocalRotation", "LocalScale"];

export type TransformValues = {readonly [typeName: string]: SceneJsonObject | null};

export function sameTransform(a: TransformValues, b: TransformValues): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

export async function transformOf(world: EditorRequester, entity: Entity): Promise<TransformValues> {
    const {components} = await world.request({op: "getEntity", entity});
    const transform: Record<string, SceneJsonObject | null> = {};
    for (const typeName of TRANSFORM_TYPE_NAMES) {
        const component = components.find(candidate => candidate.typeName === typeName);
        transform[typeName] = component === undefined ? null : component.fields as SceneJsonObject;
    }
    return transform;
}

export async function applyTransform(world: EditorRequester, entity: Entity, transform: TransformValues): Promise<void> {
    const current = await transformOf(world, entity);
    const edits: EditorFieldEdit[] = [];
    for (const [typeName, values] of Object.entries(transform)) {
        const present = current[typeName] ?? null;
        if (values === null) {
            if (present !== null) await world.request({op: "removeComponent", entity, typeName});
            continue;
        }
        if (present === null) {
            await world.request({op: "addComponent", entity, typeName, values});
            continue;
        }
        for (const [key, value] of Object.entries(values)) if (JSON.stringify(present[key]) !== JSON.stringify(value)) edits.push({entity, typeName, key, value});
    }
    if (edits.length > 0) await world.request({op: "setFields", edits});
}

import type {SceneJsonObject} from "../../engine/scene/sceneDocument";
import type {BlueprintNodeDefinition} from "./blueprintNodeDefinition";

const TITLE_SEPARATOR = " ";

export function blueprintNodeTitle(definition: BlueprintNodeDefinition, values: SceneJsonObject): string {
    const label = definition.labelOf?.(values);
    if (label !== undefined) return label.title;
    const titled = definition.titleOf?.(values);
    if (titled !== undefined) return titled;
    const named = definition.settings.map(setting => values[setting]).filter(value => typeof value === "string");
    return [definition.title, ...named].join(TITLE_SEPARATOR);
}

export function blueprintNodeCategory(definition: BlueprintNodeDefinition, values: SceneJsonObject): string {
    return definition.labelOf?.(values)?.category ?? definition.category;
}

import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonObject} from "@jsengine/engine/scene";
import {NO_PICKER_GROUP, pickerItem} from "@jsengine/engine/ui";
import type {UiPickerItem} from "@jsengine/engine/ui";
import type {EditorEntityDetails, EditorFieldDescription} from "../../editorProtocol";
import {addableComponentGroups, addableComponentLabel, componentsInEverySelected, requiredFieldCandidates} from "../../model/addableComponents";
import {requiredEntityFields} from "../../model/componentCommands";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {entityLabel} from "../../model/fieldValueText";

export interface AddComponentStep {
    readonly placeholder: string;
    readonly items: UiPickerItem[];
    readonly choices: readonly (string | Entity)[];
}

export interface PendingComponent {
    readonly typeName: string;
    readonly entities: readonly Entity[];
    readonly remaining: readonly EditorFieldDescription[];
    readonly values: SceneJsonObject;
}

export const SEARCH_COMPONENTS_PLACEHOLDER = "Search components";

const NO_SEARCH = "";
const ENTITY_DETAIL_PREFIX = "#";

export function componentStep(workspace: EditorWorkspace, details: readonly EditorEntityDetails[]): AddComponentStep {
    const groups = addableComponentGroups(workspace.schemas.values(), componentsInEverySelected(details), NO_SEARCH);
    const components = groups.flatMap(group => group.components.map(component => ({component, category: group.category})));
    return {
        placeholder: SEARCH_COMPONENTS_PLACEHOLDER,
        items: components.map(({component, category}) => pickerItem(addableComponentLabel(component), category)),
        choices: components.map(({component}) => component.typeName),
    };
}

export function requiredStep(workspace: EditorWorkspace, pending: PendingComponent): AddComponentStep | undefined {
    const field = pending.remaining[0];
    const candidates = requiredFieldCandidates(workspace.entities, pending.entities);
    if (field === undefined || candidates.length === 0) return undefined;
    return {
        placeholder: `${pending.typeName}.${field.key}`,
        items: candidates.map(summary => pickerItem(entityLabel(summary.entity, summary.name), NO_PICKER_GROUP, ENTITY_DETAIL_PREFIX + summary.entity)),
        choices: candidates.map(summary => summary.entity),
    };
}

export function pendingComponentOf(workspace: EditorWorkspace, typeName: string, entities: readonly Entity[]): PendingComponent | undefined {
    const schema = workspace.schemas.get(typeName);
    return schema === undefined ? undefined : {typeName, entities, remaining: requiredEntityFields(schema), values: {}};
}

export function withRequiredValue(pending: PendingComponent, entity: Entity): PendingComponent {
    const [field, ...remaining] = pending.remaining;
    return field === undefined ? pending : {...pending, remaining, values: {...pending.values, [field.key]: entity}};
}

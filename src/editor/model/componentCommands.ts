import type {Entity} from "../../engine/core";
import type {EditorComponentDescription, EditorComponentDetails, EditorFieldDescription} from "../editorProtocol";
import type {Command} from "./commandRegistry";
import type {ImageFieldTarget} from "./imageExtraction";
import {PREFAB_INSTANCE_TYPE_NAME} from "./prefabInstancePaths";
import {editingProblem} from "./workspaceCommandScope";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface ComponentTarget {
    readonly entities: readonly Entity[];
    readonly typeName: string;
    readonly first: EditorComponentDetails | undefined;
    readonly resetProblem?: string;
}

export interface ComponentCommands {
    readonly reset: Command<ComponentTarget>;
    readonly remove: Command<ComponentTarget>;
    readonly copyValues: Command<ComponentTarget>;
    readonly pasteValues: Command<ComponentTarget>;
    readonly extractImage: Command<ImageFieldTarget>;
    readonly inlinePattern: Command<ImageFieldTarget>;
}

export const COMPONENT_CATEGORY = "Component";
export const EXTRACT_ONE_ENTITY_REASON = "Select one entity; each inline image is extracted to its own file";
export const INLINE_ONE_ENTITY_REASON = "Select one entity; a pattern file is inlined into one entity at a time";

export const REQUIRED_ENTITY_RESET_REASON = "This component has required entity fields, so it has no default to reset to";
export const PREFAB_LINK_RESET_REASON = "This component ties the entity to its prefab; Revert puts the prefab's values back";
const NO_SCHEMA_RESET_REASON = "The game's code does not describe this component, so its defaults are not known";
const NO_COMPONENT_VALUES_REASON = "Nothing to copy yet";
const NO_COPIED_VALUES_REASON = "No component values copied";

export function requiredEntityFields(schema: EditorComponentDescription): EditorFieldDescription[] {
    return schema.fields.filter(field => field.kind === "entity" && !field.nullable);
}

function resetProblemOf(typeName: string, schema: EditorComponentDescription | undefined): string | undefined {
    if (typeName === PREFAB_INSTANCE_TYPE_NAME) return PREFAB_LINK_RESET_REASON;
    if (schema === undefined) return NO_SCHEMA_RESET_REASON;
    return requiredEntityFields(schema).length === 0 ? undefined : REQUIRED_ENTITY_RESET_REASON;
}

export function componentTargetOf(entities: readonly Entity[], typeName: string, schema: EditorComponentDescription | undefined, first: EditorComponentDetails | undefined): ComponentTarget {
    return {entities, typeName, first, resetProblem: resetProblemOf(typeName, schema)};
}

export function registerComponentCommands(scope: WorkspaceCommandScope): ComponentCommands {
    const registry = scope.registry;
    const blocked = (): string | undefined => scope.sessionProblem();
    const unwritable = (): string | undefined => scope.writingProblem();
    const oneEditedEntity = (target: ImageFieldTarget, reason: string): string | undefined =>
        unwritable() ?? editingProblem(scope.workspace()) ?? (target.entities.length === 1 ? undefined : reason);
    return {
        reset: registry.addTargeted<ComponentTarget>({
            id: "component.reset", category: COMPONENT_CATEGORY, label: "Reset",
            disabledReason: target => unwritable() ?? target.resetProblem,
            run: target => void scope.workspace().resetComponent(target.entities, target.typeName),
        }),
        remove: registry.addTargeted<ComponentTarget>({
            id: "component.remove", category: COMPONENT_CATEGORY, label: "Remove Component", disabledReason: unwritable,
            run: target => void scope.workspace().removeComponent(target.entities, target.typeName),
        }),
        copyValues: registry.addTargeted<ComponentTarget>({
            id: "component.copyValues", category: COMPONENT_CATEGORY, label: "Copy Component Values",
            disabledReason: target => blocked() ?? (target.first === undefined ? NO_COMPONENT_VALUES_REASON : undefined),
            run: target => {
                if (target.first !== undefined) scope.workspace().copyComponentValues(target.first);
            },
        }),
        pasteValues: registry.addTargeted<ComponentTarget>({
            id: "component.pasteValues", category: COMPONENT_CATEGORY, label: "Paste Component Values",
            disabledReason: target => {
                const problem = unwritable();
                if (problem !== undefined) return problem;
                const copied = scope.workspace().componentClipboard;
                if (copied === undefined) return NO_COPIED_VALUES_REASON;
                return copied.typeName === target.typeName ? undefined : `The copied values are for ${copied.typeName}`;
            },
            run: target => void scope.workspace().pasteComponentValues(target.entities, target.typeName),
        }),
        extractImage: registry.addTargeted<ImageFieldTarget>({
            id: "component.extractImage", category: COMPONENT_CATEGORY, label: "Extract to File…",
            labelFor: target => `Extract ${target.key} to File…`,
            disabledReason: target => oneEditedEntity(target, EXTRACT_ONE_ENTITY_REASON),
            run: target => void scope.workspace().extractInlineImage(target.entities[0], target.typeName, target.key),
        }),
        inlinePattern: registry.addTargeted<ImageFieldTarget>({
            id: "component.inlinePattern", category: COMPONENT_CATEGORY, label: "Inline Pattern File",
            labelFor: target => `Inline ${target.key} Pattern File`,
            disabledReason: target => oneEditedEntity(target, INLINE_ONE_ENTITY_REASON),
            run: target => void scope.workspace().inlinePatternFile(target.entities[0], target.typeName, target.key),
        }),
    };
}

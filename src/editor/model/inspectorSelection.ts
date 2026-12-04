import type {EditorComponentDescription, EditorEntityDetails} from "../editorProtocol";
import {isHiddenComponent} from "./componentVisibility";
import {entityLabel} from "./fieldValueText";
import {sharedBoolean, sharedComponents} from "./multiSelection";
import type {SharedComponent} from "./multiSelection";

export interface EntityHeaderView {
    readonly enabled: boolean | undefined;
    readonly name: string;
    readonly namePlaceholder: string;
    readonly handle: string;
}

export const NO_SELECTION_TEXT = "Select an entity in the Hierarchy or the Scene view.";
export const LOADING_TEXT = "Loading…";

const SINGLE_ENTITY = 1;
const NO_NAME = "";

export function inspectedComponents(details: readonly EditorEntityDetails[], schemas: ReadonlyMap<string, EditorComponentDescription>): SharedComponent[] {
    return sharedComponents(details).filter(component => !isHiddenComponent(schemas.get(component.typeName)));
}

export function isEditableComponent(component: Pick<SharedComponent, "inspectable">, schema: EditorComponentDescription | undefined): boolean {
    return component.inspectable && schema !== undefined && schema.persistence === "fields";
}

export function entityHeaderOf(details: readonly EditorEntityDetails[], mixedNamePlaceholder: string): EntityHeaderView {
    const names = new Set(details.map(entry => entry.name));
    const single = details.length === SINGLE_ENTITY ? details[0] : undefined;
    const sharedName = names.size === SINGLE_ENTITY ? [...names][0] ?? NO_NAME : NO_NAME;
    return {
        enabled: sharedBoolean(details.map(entry => entry.enabled)),
        name: sharedName,
        namePlaceholder: names.size === SINGLE_ENTITY ? (single === undefined ? NO_NAME : entityLabel(single.entity, null)) : mixedNamePlaceholder,
        handle: single !== undefined ? `#${single.entity}` : `${details.length} selected`,
    };
}

export function entityNameOfText(text: string): string | null {
    const trimmed = text.trim();
    return trimmed.length === 0 ? null : trimmed;
}

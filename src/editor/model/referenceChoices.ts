import type {Entity} from "../../engine/core";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorEntitySummary, EditorFieldValue} from "../editorProtocol";
import {entityLabel} from "./fieldValueText";

export interface FieldChoice {
    readonly label: string;
    readonly value: SceneJsonValue;
}

export const ENTITY_CHOICE_LIMIT = 500;
export const NO_REFERENCE_LABEL = "(none)";

const NO_REFERENCE: FieldChoice = {label: NO_REFERENCE_LABEL, value: null};

function referencedEntityOf(value: EditorFieldValue): Entity | null {
    return typeof value === "number" ? value as Entity : null;
}

function unlistedEntityLabel(entity: Entity | null, summaries: readonly EditorEntitySummary[]): string {
    if (entity === null) return NO_REFERENCE_LABEL;
    const pastLimit = summaries.find(summary => summary.entity === entity);
    return pastLimit === undefined ? `Entity ${entity} (not listed)` : entityLabel(pastLimit.entity, pastLimit.name);
}

export function entityFieldChoices(summaries: readonly EditorEntitySummary[], nullable: boolean, shownOrMixed: EditorFieldValue | undefined): FieldChoice[] {
    const choices: FieldChoice[] = summaries.slice(0, ENTITY_CHOICE_LIMIT).map(summary => ({label: entityLabel(summary.entity, summary.name), value: summary.entity}));
    if (nullable) choices.unshift(NO_REFERENCE);
    if (shownOrMixed === undefined) return choices;
    const shown = referencedEntityOf(shownOrMixed);
    if (!choices.some(choice => choice.value === shown)) choices.push({label: unlistedEntityLabel(shown, summaries), value: shown});
    return choices;
}

export function assetFieldChoices(paths: readonly string[]): FieldChoice[] {
    return [NO_REFERENCE, ...paths.map(path => ({label: path, value: {path}}))];
}

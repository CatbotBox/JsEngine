import type {Entity} from "../../engine/core";
import type {EditorComponentAccess, EditorEntitySystem, EditorEntitySummary} from "../editorProtocol";
import type {SelectionDetails} from "./editorRefresh";
import {entityLabel} from "./fieldValueText";

export type EntitySystemsShown =
    | {readonly kind: "selectOne"}
    | {readonly kind: "loading", readonly entity: Entity}
    | {readonly kind: "shown", readonly entity: Entity, readonly systems: readonly EditorEntitySystem[], readonly heading: string};

export interface EntitySystemsSource {
    readonly selection: readonly Entity[];
    readonly selectionDetails: SelectionDetails;

    summaryOf(entity: Entity): Pick<EditorEntitySummary, "name"> | undefined;
}

export type ChipAccess = EditorComponentAccess | "excluded";

export const SELECT_ONE_ENTITY_TEXT = "Select one entity to see the systems whose queries match it.";
export const ENTITY_SYSTEMS_LOADING_TEXT = "Loading…";
export const NO_MATCHING_SYSTEMS_TEXT = "No system queries match this entity.";
export const ACCESS_NOT_RECORDED_TEXT = "read/write known once it runs";
export const GROUP_SEPARATOR = " › ";

const SINGLE_SELECTION = 1;
const ONE_SYSTEM = 1;
const SELECT_ONE: EntitySystemsShown = {kind: "selectOne"};

export function entitySystemsHeading(systemCount: number, entityText: string): string {
    return `${systemCount} ${systemCount === ONE_SYSTEM ? "system matches" : "systems match"} ${entityText}`;
}

export function entitySystemsShownOf(source: EntitySystemsSource): EntitySystemsShown {
    const {selection, selectionDetails} = source;
    if (selection.length !== SINGLE_SELECTION) return SELECT_ONE;
    const entity = selection[0];
    const {details, systems} = selectionDetails;
    if (details.length !== SINGLE_SELECTION || details[0].entity !== entity || systems === undefined) return {kind: "loading", entity};
    return {kind: "shown", entity, systems: systems.systems, heading: entitySystemsHeading(systems.systems.length, entityLabel(entity, source.summaryOf(entity)?.name ?? null))};
}

export function entitySystemsPlaceholderText(shown: EntitySystemsShown): string | undefined {
    switch (shown.kind) {
        case "selectOne":
            return SELECT_ONE_ENTITY_TEXT;
        case "loading":
            return ENTITY_SYSTEMS_LOADING_TEXT;
        case "shown":
            return shown.systems.length === 0 ? NO_MATCHING_SYSTEMS_TEXT : undefined;
    }
}

export function groupPathText(system: Pick<EditorEntitySystem, "groupPath">): string {
    return system.groupPath.join(GROUP_SEPARATOR);
}

export function componentAccessTitle(typeName: string, access: ChipAccess): string {
    return `${typeName}: ${access}`;
}

export function selectSystemTitle(name: string): string {
    return `Select ${name}`;
}

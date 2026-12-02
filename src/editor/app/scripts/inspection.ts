import type {Entity} from "@jsengine/engine/core";
import type {EditorEntityDetails} from "../../editorProtocol";
import type {SelectionDetails} from "../../model/editorRefresh";
import {MAX_INSPECTED_ENTITIES} from "../../model/editorRefresh";
import type {EditorWorkspace} from "../../model/editorWorkspace";

export type InspectionKind = "none" | "loading" | "shown";

export interface Inspection {
    readonly kind: InspectionKind;
    readonly selectionDetails: SelectionDetails | undefined;
    readonly details: readonly EditorEntityDetails[];
    readonly entities: readonly Entity[];
}

const NO_DETAILS: readonly EditorEntityDetails[] = [];
const NO_ENTITIES: readonly Entity[] = [];
const NONE: Inspection = {kind: "none", selectionDetails: undefined, details: NO_DETAILS, entities: NO_ENTITIES};
const LOADING: Inspection = {kind: "loading", selectionDetails: undefined, details: NO_DETAILS, entities: NO_ENTITIES};

export function sameEntities(a: readonly Entity[], b: readonly Entity[]): boolean {
    return a.length === b.length && a.every((entity, index) => entity === b[index]);
}

export function inspectionOf(workspace: EditorWorkspace | undefined): Inspection {
    if (workspace === undefined || workspace.selection.length === 0) return NONE;
    const selectionDetails = workspace.selectionDetails;
    const details = selectionDetails.details;
    const entities = details.map(entry => entry.entity);
    if (details.length === 0 || !sameEntities(entities, workspace.selection.slice(0, MAX_INSPECTED_ENTITIES))) return LOADING;
    return {kind: "shown", selectionDetails, details, entities};
}

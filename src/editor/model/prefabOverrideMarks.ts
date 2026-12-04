import type {Entity} from "../../engine/core";
import type {SelectionDetails} from "./editorRefresh";
import {isComponentOverridden, overriddenFieldKeys, pathWithinInstance} from "./prefabInstancePaths";
import type {SummaryLookup} from "./prefabInstancePaths";

export interface PrefabInstanceTarget {
    readonly root: Entity;
    readonly sourcePath: string;
    readonly overrideCount: number;
}

export interface PrefabOverrideMarks {
    fieldKeys(typeName: string): ReadonlySet<string>;

    componentOverridden(typeName: string): boolean;
}

const SINGLE_ENTITY = 1;
const NO_KEYS: ReadonlySet<string> = new Set();

export const NO_OVERRIDE_MARKS: PrefabOverrideMarks = {
    fieldKeys: () => NO_KEYS,
    componentOverridden: () => false,
};

export function prefabInstanceTargetOf(selection: SelectionDetails): PrefabInstanceTarget | undefined {
    const {details, overrides, overridesRoot} = selection;
    if (details.length !== SINGLE_ENTITY || overrides === undefined || overridesRoot === undefined) return undefined;
    return {root: overridesRoot, sourcePath: overrides.sourcePath, overrideCount: overrides.overrides.length};
}

export function prefabOverrideMarksOf(selection: SelectionDetails, summaryOf: SummaryLookup): PrefabOverrideMarks {
    const {details, overrides, overridesRoot} = selection;
    const primary = details[0];
    if (overridesRoot === undefined || primary === undefined || details.length !== SINGLE_ENTITY) return NO_OVERRIDE_MARKS;
    const entityPath = pathWithinInstance(primary.entity, overridesRoot, summaryOf);
    if (entityPath === undefined) return NO_OVERRIDE_MARKS;
    const paths = overrides?.overrides ?? [];
    return {
        fieldKeys: typeName => overriddenFieldKeys(paths, entityPath, typeName),
        componentOverridden: typeName => isComponentOverridden(paths, entityPath, typeName),
    };
}

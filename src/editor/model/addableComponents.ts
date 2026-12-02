import type {Entity} from "../../engine/core";
import type {EditorComponentDescription, EditorEntityDetails, EditorEntitySummary} from "../editorProtocol";
import {isHiddenComponent} from "./componentVisibility";
import {missingInSome} from "./multiSelection";
import {isCurveCompanion} from "./tweenCurveCompanions";

export interface AddableComponent {
    readonly typeName: string;
    readonly inferred: boolean;
}

export interface AddableComponentGroup {
    readonly category: string;
    readonly components: readonly AddableComponent[];
}

export const INFERRED_COMPONENT_SUFFIX = " (inferred)";

export function isAddableSchema(schema: EditorComponentDescription): boolean {
    return schema.persistence === "fields" && !isHiddenComponent(schema);
}

export function addableComponentLabel(component: AddableComponent): string {
    return component.typeName + (component.inferred ? INFERRED_COMPONENT_SUFFIX : "");
}

export function addableComponentGroups(schemas: Iterable<EditorComponentDescription>, presentInAll: ReadonlySet<string>, search: string): AddableComponentGroup[] {
    const needle = search.trim().toLowerCase();
    const described = [...schemas];
    const knownTypeNames = new Set(described.map(schema => schema.typeName));
    const byCategory = new Map<string, AddableComponent[]>();
    for (const schema of described) {
        if (!isAddableSchema(schema) || presentInAll.has(schema.typeName) || isCurveCompanion(schema.typeName, knownTypeNames)) continue;
        if (needle.length > 0 && !schema.typeName.toLowerCase().includes(needle)) continue;
        let group = byCategory.get(schema.category);
        if (group === undefined) byCategory.set(schema.category, group = []);
        group.push({typeName: schema.typeName, inferred: schema.inferred});
    }
    return [...byCategory]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([category, components]) => ({category, components: components.sort((a, b) => a.typeName.localeCompare(b.typeName))}));
}

export function componentsInEverySelected(details: readonly EditorEntityDetails[]): Set<string> {
    const names = new Set(details.flatMap(entry => entry.components.map(component => component.typeName)));
    return new Set([...names].filter(typeName => !missingInSome(details, typeName)));
}

export function requiredFieldCandidates(summaries: readonly EditorEntitySummary[], selected: readonly Entity[]): EditorEntitySummary[] {
    const excluded = new Set(selected);
    return summaries.filter(summary => !excluded.has(summary.entity));
}

import type {EditorEntitySummary, EntityListChanges} from "../editorProtocol";

export interface KnownEntityList {
    readonly listing: number;
    readonly entities: readonly EditorEntitySummary[];
}

function withChanges(entities: readonly EditorEntitySummary[], {changed, removed}: EntityListChanges): readonly EditorEntitySummary[] {
    if (changed.length === 0 && removed.length === 0) return entities;
    const gone = new Set(removed), newer = new Map(changed.map(summary => [summary.entity, summary]));
    const kept: EditorEntitySummary[] = [];
    for (const summary of entities) {
        if (gone.has(summary.entity)) continue;
        kept.push(newer.get(summary.entity) ?? summary);
        newer.delete(summary.entity);
    }
    return [...kept, ...newer.values()];
}

export function entityListAfter(known: KnownEntityList | undefined, changes: EntityListChanges): KnownEntityList {
    return {listing: changes.listing, entities: changes.complete || known === undefined ? changes.changed : withChanges(known.entities, changes)};
}

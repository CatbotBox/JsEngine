import type {Entity, World} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {PrefabInstance, SceneInstance, SceneRootOrder} from "../../engine/scene";
import {isEditorOnlyArchetype} from "../../engine/scene/sceneEntityRows";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import type {AnyCT} from "../../engine/util/tokenUtils";
import type {EditorEntitySummary, EntityListChanges} from "../editorProtocol";
import {sceneEntityCount} from "./entityInspection";

type PlainSummaryField = Exclude<keyof EditorEntitySummary, "componentTypeNames">;

const LISTED_TYPES: readonly AnyCT[] = [ComponentType.of(Parent), ComponentType.of(Children), ComponentType.of(PrefabInstance), ComponentType.of(SceneInstance)];
const PLAIN_SUMMARY_FIELDS: Readonly<Record<PlainSummaryField, true>> = {
    entity: true, recordId: true, name: true, enabled: true, parent: true, siblingIndex: true, prefabSourcePath: true, sceneId: true,
};
const PLAIN_SUMMARY_KEYS = Object.keys(PLAIN_SUMMARY_FIELDS) as PlainSummaryField[];
const NO_SUMMARIES: readonly EditorEntitySummary[] = [];
const NO_REMOVED: readonly Entity[] = [];
const FIRST_LISTING_LIMIT = 2 ** 40;

interface SummaryChanges {
    readonly changed: readonly EditorEntitySummary[];
    readonly removed: readonly Entity[];
}

interface ListingState {
    readonly entityCount: number;
    readonly rootOrder: readonly Entity[] | undefined;
    readonly activeSceneId: number;
    readonly recordIdsVersion: number;
}

export interface EntityListingSource {
    summaries(): readonly EditorEntitySummary[];

    activeSceneId(): number;

    recordIdsVersion(): number;
}

function sameNames(a: readonly string[], b: readonly string[]): boolean {
    return a === b || (a.length === b.length && a.every((name, index) => name === b[index]));
}

function sameSummary(a: EditorEntitySummary, b: EditorEntitySummary): boolean {
    for (const key of PLAIN_SUMMARY_KEYS) if (a[key] !== b[key]) return false;
    return sameNames(a.componentTypeNames, b.componentTypeNames);
}

function changesOrUndefinedIfReordered(before: readonly EditorEntitySummary[], after: readonly EditorEntitySummary[]): SummaryChanges | undefined {
    const earlier = new Map(before.map(summary => [summary.entity, summary]));
    const changed: EditorEntitySummary[] = [];
    let hasAdded = false;
    for (const summary of after) {
        const known = earlier.get(summary.entity);
        if (known === undefined) {
            hasAdded = true;
            changed.push(summary);
            continue;
        }
        if (hasAdded) return undefined;
        earlier.delete(summary.entity);
        if (!sameSummary(known, summary)) changed.push(summary);
    }
    return {changed, removed: [...earlier.keys()]};
}

export class EntityListing {
    private listing = Math.floor(Math.random() * FIRST_LISTING_LIMIT);
    private entities = NO_SUMMARIES;
    private state: ListingState | undefined;
    private listedStamp = 0;

    public constructor(private readonly world: World, private readonly source: EntityListingSource) {
    }

    public changesSince(listingOrNull: number | null): EntityListChanges {
        const isKnown = listingOrNull === this.listing;
        if (isKnown && !this.mayHaveChanged()) return {listing: this.listing, complete: false, changed: NO_SUMMARIES, removed: NO_REMOVED};
        const before = this.entities, after = this.entities = this.source.summaries();
        this.state = this.currentState();
        this.listedStamp = this.world.changeStamps.advance();
        const changes = isKnown ? changesOrUndefinedIfReordered(before, after) : undefined;
        if (changes === undefined) return {listing: ++this.listing, complete: true, changed: after, removed: NO_REMOVED};
        if (changes.changed.length > 0 || changes.removed.length > 0) this.listing++;
        return {listing: this.listing, complete: false, ...changes};
    }

    private currentState(): ListingState {
        return {
            entityCount: sceneEntityCount(this.world),
            rootOrder: this.world.resources.tryGet(SceneRootOrder)?.roots,
            activeSceneId: this.source.activeSceneId(),
            recordIdsVersion: this.source.recordIdsVersion(),
        };
    }

    private mayHaveChanged(): boolean {
        const listed = this.state, now = this.currentState();
        return listed === undefined || listed.entityCount !== now.entityCount || listed.rootOrder !== now.rootOrder || listed.activeSceneId !== now.activeSceneId
            || listed.recordIdsVersion !== now.recordIdsVersion || this.world.entityManager.lastNameChangeStamp >= this.listedStamp || this.hasNewerRows();
    }

    private hasNewerRows(): boolean {
        for (const archetype of this.world.archetypes.values()) {
            if (isEditorOnlyArchetype(archetype)) continue;
            if (archetype.lastStructuralChangeStamp >= this.listedStamp) return true;
            for (const type of LISTED_TYPES) if ((archetype.getColumn(type)?.lastChangeStamp ?? 0) >= this.listedStamp) return true;
        }
        return false;
    }
}

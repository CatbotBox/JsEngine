import type {Entity} from "../../engine/core";
import type {EditorRecordId, EditorSceneRef, InstantiateEntitiesRequest, InstantiateEntitiesResult} from "../editorProtocol";
import {linksLeftByRemoval, restoreLinks} from "./subtreeLinks";
import type {SubtreeLinks} from "./subtreeLinks";
import {handleOf, needsAll, PresenceCommand} from "./undoStack";
import type {EntityRef, EntityRefs, UndoContext, UndoDirection, UndoWrite} from "./undoStack";

export interface RecordedSubtree {
    readonly root: EntityRef;
    readonly entities: readonly EntityRef[];
    readonly recordIds?: readonly EditorRecordId[];
    readonly documentText: string;
    readonly parent: EntityRef | null;
    readonly siblingIndex: number;
    readonly scene?: EditorSceneRef;
    readonly links?: SubtreeLinks;
}

export interface SubtreeRecord {
    readonly root: Entity;
    readonly entitiesInCreationOrder: readonly Entity[];
    readonly recordIds?: readonly EditorRecordId[];
    readonly documentText: string;
    readonly parent: Entity | null;
    readonly siblingIndex: number;
    readonly scene?: EditorSceneRef;
    readonly links?: SubtreeLinks;
}

export function recordSubtree(refs: EntityRefs, record: SubtreeRecord): RecordedSubtree {
    const recorded: RecordedSubtree = {
        root: refs.refOf(record.root),
        entities: record.entitiesInCreationOrder.map(entity => refs.refOf(entity)),
        documentText: record.documentText,
        parent: record.parent === null ? null : refs.refOf(record.parent),
        siblingIndex: record.siblingIndex,
    };
    const withRecordIds = record.recordIds === undefined ? recorded : {...recorded, recordIds: record.recordIds};
    const withScene = record.scene === undefined ? withRecordIds : {...withRecordIds, scene: record.scene};
    return record.links === undefined ? withScene : {...withScene, links: record.links};
}

function rebindRecreated(refs: EntityRefs, subtree: RecordedSubtree, created: InstantiateEntitiesResult): void {
    const createdByRecordId = new Map<number, Entity>();
    created.recordIds.forEach((recordId, index) => {
        if (recordId !== null && !createdByRecordId.has(recordId)) createdByRecordId.set(recordId, created.entities[index]);
    });
    const recordIds = subtree.recordIds !== undefined && subtree.recordIds.length === subtree.entities.length ? subtree.recordIds : undefined;
    const claimed = new Set<Entity>();
    const unpaired: number[] = [];
    subtree.entities.forEach((ref, index) => {
        const recordId = recordIds?.[index] ?? null;
        const target = recordId === null ? undefined : createdByRecordId.get(recordId);
        if (target === undefined || claimed.has(target)) {
            unpaired.push(index);
            return;
        }
        claimed.add(target);
        refs.rebind(ref, target);
    });
    if (created.entities.length === subtree.entities.length) {
        for (const index of unpaired) {
            const target = created.entities[index];
            if (claimed.has(target)) continue;
            claimed.add(target);
            refs.rebind(subtree.entities[index], target);
        }
    }
    const root = created.roots[0];
    if (!subtree.root.alive && root !== undefined) refs.rebind(subtree.root, root);
}

export class ExistenceCommand extends PresenceCommand {
    public constructor(label: string, private readonly subtrees: readonly RecordedSubtree[], presentAfter: boolean) {
        super(label, presentAfter);
    }

    public writes(direction: UndoDirection): readonly UndoWrite[] {
        return this.subtrees.flatMap((subtree): UndoWrite[] => {
            const members = [subtree.root, ...subtree.entities.filter(ref => ref !== subtree.root)];
            if (!this.isAdding(direction)) return members.map(ref => ({kind: "destroy", ref}));
            return [...members.map((ref): UndoWrite => ({kind: "create", ref})), ...needsAll(subtree.parent === null ? [] : [subtree.parent])];
        });
    }

    protected async remove(context: UndoContext): Promise<void> {
        for (const subtree of this.subtrees) {
            await context.client.request({op: "destroyEntity", entity: handleOf(subtree.root)});
            for (const ref of subtree.entities) context.refs.markDead(ref);
            context.refs.markDead(subtree.root);
        }
    }

    protected async add(context: UndoContext): Promise<void> {
        const recreated = new Set(this.subtrees.flatMap(subtree => [subtree.root, ...subtree.entities]));
        const links: SubtreeLinks[] = [];
        for (const subtree of this.subtrees) if (subtree.links !== undefined) links.push(await linksLeftByRemoval(context, subtree.links, recreated));
        const ordered = [...this.subtrees].sort((a, b) => a.siblingIndex - b.siblingIndex);
        for (const subtree of ordered) {
            const parent = subtree.parent === null ? null : handleOf(subtree.parent);
            const placed: InstantiateEntitiesRequest = parent === null && subtree.scene !== undefined
                ? {op: "instantiateEntities", documentText: subtree.documentText, parent, siblingIndex: subtree.siblingIndex, scene: subtree.scene}
                : {op: "instantiateEntities", documentText: subtree.documentText, parent, siblingIndex: subtree.siblingIndex};
            const request: InstantiateEntitiesRequest = subtree.recordIds === undefined ? placed : {...placed, recordIds: subtree.recordIds};
            rebindRecreated(context.refs, subtree, await context.client.request(request));
        }
        for (const link of links) await restoreLinks(context, link);
    }
}

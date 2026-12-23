import type {Entity} from "../../engine/core";
import type {InstantiateEntitiesResult} from "../editorProtocol";
import {linksOwnedBy, livingHandleOf, storedLinksOf} from "./subtreeLinks";
import type {LinkShapes, SubtreeLinks} from "./subtreeLinks";
import type {EntityRef, HandleOrNullOf, UndoContext} from "./undoStack";

export interface CopiedEntities {
    readonly documentText: string;
    readonly entities: readonly EntityRef[];
    readonly links: SubtreeLinks;
}

export async function copiedEntityGroups(context: UndoContext & LinkShapes, groups: readonly (readonly Entity[])[]): Promise<CopiedEntities[]> {
    const captured = await context.client.request({op: "captureEntities", groups});
    return captured.groups.map(({documentText, entities, links}) => {
        const refs = entities.map(entity => context.refs.refOf(entity));
        return {documentText, entities: refs, links: linksOwnedBy(storedLinksOf(context.refs, links, context), new Set(refs))};
    });
}

export class CreatedHandles {
    private readonly byOriginal = new Map<EntityRef, Entity>();

    public add(originals: readonly EntityRef[], created: InstantiateEntitiesResult): void {
        originals.forEach((original, index) => this.byOriginal.set(original, created.entities[index]));
    }

    public handleOr(otherwise: HandleOrNullOf = livingHandleOf): HandleOrNullOf {
        return ref => this.byOriginal.get(ref) ?? otherwise(ref);
    }
}

import type {Entity} from "../../engine/core";
import type {CollabMember, CollabRecordId} from "../project/collabProtocol";
import type {EditorStorage} from "./editorStorage";
import type {EditorWorkspace} from "./editorWorkspace";
import {LatestOnly} from "./latestOnly";

export interface OthersSelection {
    readonly entity: Entity;
    readonly members: readonly CollabMember[];
}

export type OthersSelectionsWorkspace = Pick<EditorWorkspace, "collaboration" | "entities" | "scenes">;

export interface OthersSelectionsHost {
    readonly workspace: OthersSelectionsWorkspace;
    readonly storage: EditorStorage;

    send(entities: readonly Entity[]): Promise<void>;
}

export const OTHERS_SELECTIONS_STORAGE_KEY = "jsengine.editor.othersSelectionsShown";
export const MAX_OTHERS_BOUNDS = 64;

const NOTHING_SELECTED: readonly OthersSelection[] = [];
const NO_ENTITIES: readonly Entity[] = [];
const HIDDEN_TEXT = String(false);

function recordKeyOf(sceneId: number, recordId: CollabRecordId): string {
    return `${sceneId}:${recordId}`;
}

export function othersSelectionsOf(workspace: OthersSelectionsWorkspace): readonly OthersSelection[] {
    const collaboration = workspace.collaboration, selfId = collaboration?.selfIdOrNone;
    const others = collaboration?.members.filter(member => member.id !== selfId && member.presence.selection.length > 0) ?? [];
    if (others.length === 0) return NOTHING_SELECTED;
    const sceneIds = new Map(workspace.scenes.worldScenes.scenes.map(scene => [scene.path, scene.id]));
    const entities = new Map<string, Entity>();
    for (const summary of workspace.entities) if (summary.recordId !== null) entities.set(recordKeyOf(summary.sceneId, summary.recordId), summary.entity);
    const membersOf = new Map<Entity, CollabMember[]>();
    for (const member of others) {
        for (const ref of member.presence.selection) {
            const sceneId = sceneIds.get(ref.path);
            const entity = sceneId === undefined ? undefined : entities.get(recordKeyOf(sceneId, ref.recordId));
            if (entity === undefined) continue;
            const members = membersOf.get(entity);
            if (members === undefined) membersOf.set(entity, [member]);
            else if (!members.includes(member)) members.push(member);
        }
    }
    return [...membersOf].slice(0, MAX_OTHERS_BOUNDS).map(([entity, members]) => ({entity, members}));
}

export class OthersSelections {
    private current: readonly OthersSelection[] = NOTHING_SELECTED;
    private currentEntities: readonly Entity[] = NO_ENTITIES;
    private worldListed = true;
    private shownHere: boolean;
    private readonly sender = new LatestOnly();

    public constructor(private readonly host: OthersSelectionsHost) {
        this.shownHere = host.storage.read(OTHERS_SELECTIONS_STORAGE_KEY) !== HIDDEN_TEXT;
    }

    public get shown(): boolean {
        return this.shownHere;
    }

    public get all(): readonly OthersSelection[] {
        return this.current;
    }

    public get entities(): readonly Entity[] {
        return this.currentEntities;
    }

    public setShown(shown: boolean): void {
        this.shownHere = shown;
        this.host.storage.write(OTHERS_SELECTIONS_STORAGE_KEY, String(shown));
        this.refresh();
    }

    public refresh(): void {
        if (!this.worldListed) return;
        this.current = this.shownHere ? othersSelectionsOf(this.host.workspace) : NOTHING_SELECTED;
        const entities = this.current.map(selection => selection.entity), known = this.currentEntities;
        if (entities.length === known.length && entities.every((entity, index) => entity === known[index])) return;
        this.currentEntities = entities;
        this.sender.run(() => this.host.send(this.currentEntities));
    }

    public entitiesListed(): void {
        if (this.worldListed) return;
        this.worldListed = true;
        this.refresh();
    }

    public worldReplaced(): void {
        this.worldListed = false;
        this.current = NOTHING_SELECTED;
        this.currentEntities = NO_ENTITIES;
    }
}

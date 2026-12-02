import type {Entity} from "../../engine/core";
import type {EditorEvent} from "../editorProtocol";
import {EditorEventRelay} from "./editorEventRelay";
import type {EditorSession, EntityRemap} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import type {EditorWorkspaceServices} from "./editorWorkspace";
import type {ProjectWorldChange} from "./projectPlayWorld";

function unchangedHandlesOf(workspace: EditorWorkspace): EntityRemap {
    return new Map<Entity, Entity>(workspace.entities.map(summary => [summary.entity, summary.entity]));
}

export class ProjectWorldWorkspace {
    public readonly events = new EditorEventRelay();
    private current: EditorWorkspace | undefined;
    private queue: Promise<void> = Promise.resolve();
    private disposed = false;

    public constructor(private readonly services: EditorWorkspaceServices) {
    }

    public get workspace(): EditorWorkspace | undefined {
        return this.current;
    }

    public receive(event: EditorEvent): void {
        this.events.deliver(event);
    }

    public sessionChanged(change: ProjectWorldChange, session: EditorSession | undefined, remap: EntityRemap): Promise<void> {
        if (this.disposed || session === undefined) return this.queue;
        const existing = this.current;
        if (existing === undefined) {
            const workspace = this.current = new EditorWorkspace(session, this.services);
            return this.enqueue(async () => {
                await workspace.start();
                await workspace.scenes.openStartScene();
            });
        }
        const handles = change === "reloaded" ? remap : unchangedHandlesOf(existing);
        return this.enqueue(() => existing.replaceSession(session, handles));
    }

    public dispose(): void {
        this.disposed = true;
        this.current?.stop();
    }

    private enqueue(work: () => Promise<void>): Promise<void> {
        const result = this.queue.then(() => this.disposed ? undefined : work());
        this.queue = result.catch(() => undefined);
        return result;
    }
}

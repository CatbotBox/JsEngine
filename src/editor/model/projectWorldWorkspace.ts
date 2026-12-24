import type {EditorEvent} from "../editorProtocol";
import {EditorEventRelay} from "./editorEventRelay";
import type {EditorSession, EntityRemap} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import type {EditorWorkspaceServices} from "./editorWorkspace";
import type {ProjectWorldChange} from "./projectPlayWorld";

export class ProjectWorldWorkspace {
    public readonly events = new EditorEventRelay();
    private current: EditorWorkspace | undefined;
    private queue: Promise<void> = Promise.resolve();
    private generation = 0;
    private disposed = false;

    public constructor(private readonly services: EditorWorkspaceServices) {
    }

    public get workspace(): EditorWorkspace | undefined {
        return this.current;
    }

    public whenSettled(): Promise<void> {
        return this.queue;
    }

    public async whenSceneKept(): Promise<void> {
        await this.queue;
        await this.current?.keepShownScene();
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
        if (change !== "reloaded") return this.enqueue(() => existing.startInNewWorld(session, change === "startedFromOlder" ? "older" : "latest"));
        existing.scenes.carriedInto(session);
        return this.enqueue(() => existing.replaceSession(session, remap));
    }

    public close(): void {
        this.generation++;
        this.current?.stop();
        this.current = undefined;
    }

    public dispose(): void {
        this.disposed = true;
        this.close();
    }

    private enqueue(work: () => Promise<void>): Promise<void> {
        const generation = this.generation;
        const current = (): boolean => !this.disposed && generation === this.generation;
        const result = this.queue.then(() => current() ? work().catch(error => {
            if (current()) throw error;
        }) : undefined);
        this.queue = result.catch(() => undefined);
        return result;
    }
}

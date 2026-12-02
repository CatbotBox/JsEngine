import type {EditorEvent} from "../editorProtocol";
import type {EditorEventSource} from "./editorSession";

export class EditorEventRelay implements EditorEventSource {
    private readonly listeners = new Set<(event: EditorEvent) => void>();

    public onEvent(listener: (event: EditorEvent) => void): () => void {
        const entry = (event: EditorEvent): void => listener(event);
        this.listeners.add(entry);
        return () => {
            this.listeners.delete(entry);
        };
    }

    public deliver(event: EditorEvent): void {
        for (const listener of [...this.listeners]) listener(event);
    }
}

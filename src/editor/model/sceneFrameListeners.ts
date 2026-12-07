import type {EditorFrameInfo} from "../editorProtocol";
import type {SceneFrameSource} from "./editorSession";

export class SceneFrameListeners implements SceneFrameSource {
    private readonly listeners = new Set<(info: EditorFrameInfo) => void>();

    public onFrameInfo(listener: (info: EditorFrameInfo) => void): () => void {
        const entry = (info: EditorFrameInfo): void => listener(info);
        this.listeners.add(entry);
        return () => {
            this.listeners.delete(entry);
        };
    }

    public deliver(info: EditorFrameInfo): void {
        for (const listener of [...this.listeners]) listener(info);
    }
}

import type {EditorViewInfo} from "../editorProtocol";
import type {SceneFrameSource} from "../model/editorSession";

export class SceneFrameListeners implements SceneFrameSource {
    private readonly listeners = new Set<(info: EditorViewInfo) => void>();

    public onFrameInfo(listener: (info: EditorViewInfo) => void): () => void {
        const entry = (info: EditorViewInfo): void => listener(info);
        this.listeners.add(entry);
        return () => {
            this.listeners.delete(entry);
        };
    }

    public deliver(info: EditorViewInfo): void {
        for (const listener of [...this.listeners]) listener(info);
    }
}

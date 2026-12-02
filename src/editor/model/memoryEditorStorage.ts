import type {EditorStorage} from "./editorStorage";

export class MemoryEditorStorage implements EditorStorage {
    public readonly values = new Map<string, string>();

    public read(key: string): string | null {
        return this.values.get(key) ?? null;
    }

    public write(key: string, value: string): void {
        this.values.set(key, value);
    }
}

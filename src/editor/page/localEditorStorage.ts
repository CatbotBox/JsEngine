import {readStorage, writeStorage} from "./dom";
import type {EditorStorage} from "../model/editorStorage";

export class LocalEditorStorage implements EditorStorage {
    public constructor(private readonly window: Window | null) {
    }

    public read(key: string): string | null {
        return readStorage(this.window, key);
    }

    public write(key: string, value: string): void {
        writeStorage(this.window, key, value);
    }
}

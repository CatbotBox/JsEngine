import {MAX_DISPLAY_NAME_LENGTH} from "../project/collabProtocol";
import type {EditorStorage} from "./editorStorage";

export const DISPLAY_NAME_STORAGE_KEY = "jsengine.editor.displayName";
export const NO_DISPLAY_NAME_TEXT = "";

export function displayNameOf(text: string | null): string | null {
    const trimmed = (text ?? NO_DISPLAY_NAME_TEXT).trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
    return trimmed.length === 0 ? null : trimmed;
}

export function displayNameText(name: string | null): string {
    return name ?? NO_DISPLAY_NAME_TEXT;
}

export function storedDisplayName(storage: EditorStorage): string | null {
    return displayNameOf(storage.read(DISPLAY_NAME_STORAGE_KEY));
}

export function storeDisplayName(storage: EditorStorage, text: string): string | null {
    const name = displayNameOf(text);
    storage.write(DISPLAY_NAME_STORAGE_KEY, displayNameText(name));
    return name;
}

import {DEFAULT_NETWORK_PLAY_SETTINGS, isNetworkPlaySettings, networkPlaySettingsOf} from "./editorSettings";
import type {EditorSettings, NetworkPlaySettings} from "./editorSettings";

export interface NetworkPlaySettingsStore {
    load(): Promise<NetworkPlaySettings>;
    save(settings: NetworkPlaySettings): Promise<NetworkPlaySettings>;
    onSaved(listener: (settings: NetworkPlaySettings) => void): () => void;
}

export interface NetworkPlaySettingsBackend {
    read(): Promise<NetworkPlaySettings | undefined>;
    write(settings: NetworkPlaySettings): Promise<NetworkPlaySettings>;
}

export interface NetworkPlayKeyValueStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export interface EditorSettingsServer {
    editorSettings(): Promise<EditorSettings>;
    updateEditorSettings(settings: EditorSettings): Promise<EditorSettings>;
}

export function serverNetworkPlaySettings(server: EditorSettingsServer): NetworkPlaySettingsBackend {
    return {
        read: async () => (await server.editorSettings()).network,
        write: async settings => (await server.updateEditorSettings({network: settings})).network ?? settings,
    };
}

export const NETWORK_PLAY_STORAGE_KEY_PREFIX = "jsengine.editor.networkPlay:";

export function networkPlayStorageKey(projectName: string): string {
    return NETWORK_PLAY_STORAGE_KEY_PREFIX + projectName;
}

function parsedSettings(text: string | null): NetworkPlaySettings | undefined {
    if (text === null) return undefined;
    try {
        const parsed: unknown = JSON.parse(text);
        return isNetworkPlaySettings(parsed) ? networkPlaySettingsOf(parsed) : undefined;
    } catch {
        return undefined;
    }
}

export function storageNetworkPlaySettings(storage: NetworkPlayKeyValueStorage | undefined, projectName: string): NetworkPlaySettingsBackend {
    const key = networkPlayStorageKey(projectName);
    return {
        read: async () => {
            try {
                return parsedSettings(storage?.getItem(key) ?? null);
            } catch {
                return undefined;
            }
        },
        write: async settings => {
            const saved = networkPlaySettingsOf(settings);
            if (storage === undefined) throw new Error("this browser keeps no local storage for the editor's network play settings");
            storage.setItem(key, JSON.stringify(saved));
            return saved;
        },
    };
}

export class CachedNetworkPlaySettings implements NetworkPlaySettingsStore {
    private loaded: Promise<NetworkPlaySettings> | undefined;
    private readonly listeners = new Set<(settings: NetworkPlaySettings) => void>();

    public constructor(private readonly backend: NetworkPlaySettingsBackend) {
    }

    public load(): Promise<NetworkPlaySettings> {
        return this.loaded ??= this.backend.read().then(settings => settings ?? DEFAULT_NETWORK_PLAY_SETTINGS, () => DEFAULT_NETWORK_PLAY_SETTINGS);
    }

    public async save(settings: NetworkPlaySettings): Promise<NetworkPlaySettings> {
        const saved = await this.backend.write(networkPlaySettingsOf(settings));
        this.loaded = Promise.resolve(saved);
        for (const listener of [...this.listeners]) listener(saved);
        return saved;
    }

    public onSaved(listener: (settings: NetworkPlaySettings) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }
}

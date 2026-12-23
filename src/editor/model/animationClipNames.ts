import {isSpriteAnimationFile, parseSpriteAnimationFile} from "../../engine/animation/spriteAnimationFile";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {CurrentProjectFiles} from "./currentProjectFiles";
import {normalizeProjectPath} from "./projectFiles";

export type AnimationClipsChangedListener = (paths: readonly string[]) => void;

async function loadClipNames(files: ProjectFileSystem, path: string): Promise<readonly string[] | undefined> {
    try {
        const text = await files.readText(path);
        return isSpriteAnimationFile(path) ? parseSpriteAnimationFile(text, path).clips.map(clip => clip.name) : undefined;
    } catch {
        return undefined;
    }
}

export class AnimationClipNames {
    private readonly cache = new Map<string, Promise<readonly string[] | undefined>>();
    private readonly listeners = new Set<AnimationClipsChangedListener>();
    private readonly files: CurrentProjectFiles;

    public constructor(filesOf: () => ProjectFileSystem) {
        this.files = new CurrentProjectFiles(filesOf, {replaced: () => this.cache.clear(), changed: paths => this.filesChanged(paths)});
    }

    public names(path: string): Promise<readonly string[] | undefined> {
        const files = this.files.current();
        const normalized = normalizeProjectPath(path);
        const cached = this.cache.get(normalized);
        if (cached !== undefined) return cached;
        const loading = loadClipNames(files, normalized);
        this.cache.set(normalized, loading);
        return loading;
    }

    public onChanged(listener: AnimationClipsChangedListener): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    public dispose(): void {
        this.files.dispose();
        this.cache.clear();
        this.listeners.clear();
    }

    private filesChanged(paths: readonly string[]): void {
        const dropped = paths.map(normalizeProjectPath).filter(path => this.cache.delete(path));
        if (dropped.length === 0) return;
        for (const listener of [...this.listeners]) listener(dropped);
    }
}

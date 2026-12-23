import {isSpriteAnimationFile, parseSpriteAnimationFile} from "../../engine/animation/spriteAnimationFile";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {normalizeProjectPath} from "./projectFiles";

export type AnimationClipsChangedListener = (paths: readonly string[]) => void;

const NO_SUBSCRIPTION = (): void => undefined;

export class AnimationClipNames {
    private readonly cache = new Map<string, Promise<readonly string[] | undefined>>();
    private readonly listeners = new Set<AnimationClipsChangedListener>();
    private boundFiles: ProjectFileSystem | undefined;
    private unsubscribeFiles: () => void = NO_SUBSCRIPTION;

    public constructor(private readonly filesOf: () => ProjectFileSystem) {
    }

    public names(path: string): Promise<readonly string[] | undefined> {
        this.bindCurrentFiles();
        const normalized = normalizeProjectPath(path);
        const cached = this.cache.get(normalized);
        if (cached !== undefined) return cached;
        const loading = this.load(normalized);
        this.cache.set(normalized, loading);
        return loading;
    }

    public onChanged(listener: AnimationClipsChangedListener): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    public dispose(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = NO_SUBSCRIPTION;
        this.boundFiles = undefined;
        this.cache.clear();
        this.listeners.clear();
    }

    private bindCurrentFiles(): void {
        const files = this.filesOf();
        if (files === this.boundFiles) return;
        this.unsubscribeFiles();
        this.cache.clear();
        this.boundFiles = files;
        this.unsubscribeFiles = files.onChange(change => this.filesChanged(change.paths));
    }

    private filesChanged(paths: readonly string[]): void {
        const dropped = paths.map(normalizeProjectPath).filter(path => this.cache.delete(path));
        if (dropped.length === 0) return;
        for (const listener of [...this.listeners]) listener(dropped);
    }

    private async load(path: string): Promise<readonly string[] | undefined> {
        const files = this.boundFiles;
        if (files === undefined) return undefined;
        try {
            const text = await files.readText(path);
            return isSpriteAnimationFile(path) ? parseSpriteAnimationFile(text, path).clips.map(clip => clip.name) : undefined;
        } catch {
            return undefined;
        }
    }
}

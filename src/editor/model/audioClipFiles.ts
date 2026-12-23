import {AudioClip} from "../../engine/audio/audioClip";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {CurrentProjectFiles} from "./currentProjectFiles";
import {normalizeProjectPath} from "./projectFiles";

export class AudioClipFiles {
    private readonly clips = new Map<string, AudioClip>();
    private readonly files: CurrentProjectFiles;

    public constructor(filesOf: () => ProjectFileSystem, private readonly onForgotten: (clip: AudioClip) => void) {
        this.files = new CurrentProjectFiles(filesOf, {replaced: () => this.forget([...this.clips.keys()]), changed: paths => this.forget(paths.map(normalizeProjectPath))});
    }

    public clip(path: string): AudioClip {
        this.files.current();
        const normalized = normalizeProjectPath(path), known = this.clips.get(normalized);
        if (known !== undefined) return known;
        const clip = new AudioClip(normalized, () => this.files.current().read(normalized));
        this.clips.set(normalized, clip);
        return clip;
    }

    public all(): Iterable<AudioClip> {
        return this.clips.values();
    }

    public dispose(): void {
        this.files.dispose();
        this.forget([...this.clips.keys()]);
    }

    private forget(paths: readonly string[]): void {
        for (const path of paths) {
            const clip = this.clips.get(path);
            if (clip === undefined) continue;
            this.clips.delete(path);
            this.onForgotten(clip);
        }
    }
}

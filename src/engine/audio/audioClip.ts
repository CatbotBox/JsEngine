import type {FileSource} from "../platform/platform";
import type {AssetType} from "../scene/assetTypes";
import {audioClipPreloadsByDefault, audioClipSidecarPathOf} from "./audioClipSidecar";
import {errorText} from "../debugging/errorText";

export const AUDIO_CLIP_ASSET_TYPE_NAME = "audioClip";

export const AUDIO_CLIP_FILE_SUFFIXES: readonly string[] = [".wav", ".mp3", ".ogg", ".opus"];

export type AudioClipFetcher = () => Promise<Uint8Array>;

export class AudioClip {
    public durationSeconds: number | undefined = undefined;
    public problem: string | undefined = undefined;
    public readonly fetcherOrNone: AudioClipFetcher | undefined;
    private bytes: Uint8Array | undefined;
    private readonly files: FileSource | undefined;

    public constructor(public readonly sourcePath: string, source: Uint8Array | FileSource | AudioClipFetcher) {
        this.bytes = source instanceof Uint8Array ? source : undefined;
        this.fetcherOrNone = typeof source === "function" ? source : undefined;
        this.files = typeof source === "function" || source instanceof Uint8Array ? undefined : source;
    }

    public static fromFile(path: string, files: FileSource): AudioClip {
        if (!files.exists(path)) throw new Error(`Audio clip "${path}" was not found`);
        return new AudioClip(path, files);
    }

    public bytesIfReadable(): Uint8Array | undefined {
        if (this.bytes !== undefined) return this.bytes;
        try {
            return this.readBytes();
        } catch {
            return undefined;
        }
    }

    public readBytes(): Uint8Array {
        const bytes = this.bytes, files = this.files;
        if (bytes !== undefined) return bytes;
        if (files === undefined) throw new Error(`Audio clip "${this.sourcePath}" was not fetched yet`);
        try {
            return this.bytes = files.readBytes(this.sourcePath);
        } catch (error) {
            throw new Error(`Audio clip "${this.sourcePath}" could not be read: ${errorText(error)}`);
        }
    }
}

export const AUDIO_CLIP_ASSET_TYPE: AssetType<AudioClip> = {
    name: AUDIO_CLIP_ASSET_TYPE_NAME,
    valueName: "AudioClip",
    fileSuffixes: AUDIO_CLIP_FILE_SUFFIXES,
    preloadsByDefault: audioClipPreloadsByDefault,
    sidecarFiles: path => [audioClipSidecarPathOf(path)],
    isAsset: (value): value is AudioClip => value instanceof AudioClip,
    load: (path, loader) => loader.loadCached(AUDIO_CLIP_ASSET_TYPE_NAME, path, () => AudioClip.fromFile(path, loader.loadOptions.files)),
    pathOf: clip => clip.sourcePath,
};

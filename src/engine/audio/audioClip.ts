import type {FileSource} from "../platform/platform";
import type {AssetType} from "../scene/assetTypes";
import {audioClipPreloadsByDefault, audioClipSidecarPathOf} from "./audioClipSidecar";

export const AUDIO_CLIP_ASSET_TYPE_NAME = "audioClip";

export const AUDIO_CLIP_FILE_SUFFIXES: readonly string[] = [".wav", ".mp3", ".ogg", ".opus"];

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export class AudioClip {
    private bytes: Uint8Array | undefined;
    private readonly files: FileSource | undefined;

    public constructor(public readonly sourcePath: string, bytesOrFiles: Uint8Array | FileSource) {
        if (bytesOrFiles instanceof Uint8Array) {
            this.bytes = bytesOrFiles;
            this.files = undefined;
        } else {
            this.bytes = undefined;
            this.files = bytesOrFiles;
        }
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
        const bytes = this.bytes;
        if (bytes !== undefined) return bytes;
        try {
            return this.bytes = this.files!.readBytes(this.sourcePath);
        } catch (error) {
            throw new Error(`Audio clip "${this.sourcePath}" could not be read: ${describeError(error)}`);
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

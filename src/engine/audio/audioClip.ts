import type {AssetType} from "../scene/assetTypes";

export const AUDIO_CLIP_ASSET_TYPE_NAME = "audioClip";

const AUDIO_CLIP_FILE_SUFFIXES: readonly string[] = [".wav", ".mp3", ".ogg", ".opus"];

export class AudioClip {
    public constructor(public readonly sourcePath: string, public readonly bytes: Uint8Array) {
    }
}

export const AUDIO_CLIP_ASSET_TYPE: AssetType<AudioClip> = {
    name: AUDIO_CLIP_ASSET_TYPE_NAME,
    valueName: "AudioClip",
    fileSuffixes: AUDIO_CLIP_FILE_SUFFIXES,
    isAsset: (value): value is AudioClip => value instanceof AudioClip,
    load: (path, loader) => loader.loadCached(AUDIO_CLIP_ASSET_TYPE_NAME, path, () => new AudioClip(path, loader.loadOptions.files.readBytes(path))),
    pathOf: clip => clip.sourcePath,
};

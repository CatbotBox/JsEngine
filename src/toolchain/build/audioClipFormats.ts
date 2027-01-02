import type {HostTarget} from "../targets";

export interface AudioClipFormat {
    readonly extension: string;
    readonly varyingSupport?: string;
}

const OGG_DECODING_VARIES_BY_BROWSER = "Safari before version 18.4 decodes neither Ogg Vorbis nor Ogg Opus, and later ones not everywhere; .wav and .mp3 play in every browser, and an .mp3 loops without a gap when its LOOPSTART and LOOPLENGTH tags name the part to repeat";

export const AUDIO_CLIP_FORMATS: Readonly<Record<HostTarget, readonly AudioClipFormat[]>> = {
    web: [
        {extension: ".wav"},
        {extension: ".mp3"},
        {extension: ".ogg", varyingSupport: OGG_DECODING_VARIES_BY_BROWSER},
        {extension: ".opus", varyingSupport: OGG_DECODING_VARIES_BY_BROWSER},
    ],
    window: [
        {extension: ".wav"},
        {extension: ".mp3"},
        {extension: ".ogg"},
        {extension: ".opus"},
    ],
};

export function audioClipFormatOf(target: HostTarget, path: string): AudioClipFormat | undefined {
    const lower = path.toLowerCase();
    return AUDIO_CLIP_FORMATS[target].find(format => lower.endsWith(format.extension));
}

export function audioClipFormatWarnings(target: HostTarget, paths: readonly string[]): string[] {
    return paths.flatMap(path => {
        const reason = audioClipFormatOf(target, path)?.varyingSupport;
        return reason === undefined ? [] : [`${path} may not play on the ${target} target: ${reason}`];
    });
}

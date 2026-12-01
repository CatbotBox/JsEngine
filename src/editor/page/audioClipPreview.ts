import type {WebAudioBuffer, WebAudioBufferSourceNode, WebAudioContext} from "../../engine/audio/webAudioContext";
import type {AudioPreviewState} from "../project/editorUiHooks";
import {errorText} from "./errorText";

export type PreviewAudioContextFactory = () => WebAudioContext | undefined;

export interface ClipBytesSource {
    read(path: string): Promise<Uint8Array>;
}

interface PreviewPlayback {
    readonly path: string;
    readonly generation: number;
    source: WebAudioBufferSourceNode | undefined;
}

export const NO_WEB_AUDIO_TEXT = "This browser has no Web Audio (AudioContext), so clips cannot be previewed";

export function createBrowserPreviewContext(): WebAudioContext | undefined {
    return typeof AudioContext === "undefined" ? undefined : new AudioContext();
}

function ignoreRejection(): void {
}

export class AudioClipPreview {
    private context: WebAudioContext | undefined;
    private unavailable = false;
    private playback: PreviewPlayback | undefined;
    private generation = 0;
    private readonly durations = new Map<string, number>();
    private readonly failures = new Map<string, string>();
    private readonly listeners = new Set<() => void>();

    public constructor(private readonly createContext: PreviewAudioContextFactory, private readonly files: ClipBytesSource) {
    }

    public get playingPath(): string | undefined {
        return this.playback?.path;
    }

    public stateOf(path: string): AudioPreviewState {
        const playback = this.playback;
        if (playback !== undefined && playback.path === path) return playback.source === undefined ? "loading" : "playing";
        return this.failures.has(path) ? "failed" : "idle";
    }

    public durationSecondsOf(path: string): number | undefined {
        return this.durations.get(path);
    }

    public errorOf(path: string): string | undefined {
        return this.failures.get(path);
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public toggle(path: string): void {
        if (this.playback?.path === path) {
            this.stop();
            return;
        }
        this.release();
        const context = this.contextOrUndefined();
        if (context === undefined) {
            this.failures.set(path, NO_WEB_AUDIO_TEXT);
            this.changed();
            return;
        }
        context.resume().catch(ignoreRejection);
        const playback: PreviewPlayback = {path, generation: ++this.generation, source: undefined};
        this.playback = playback;
        this.failures.delete(path);
        this.changed();
        void this.start(context, playback);
    }

    public stop(): void {
        if (this.playback === undefined) return;
        this.release();
        this.changed();
    }

    public measure(path: string): void {
        const context = this.context;
        if (context === undefined) return;
        void this.decoded(context, path).then(() => this.changed(), (error: unknown) => {
            this.failures.set(path, errorText(error));
            this.changed();
        });
    }

    private contextOrUndefined(): WebAudioContext | undefined {
        if (this.context !== undefined || this.unavailable) return this.context;
        const context = this.createContext();
        if (context === undefined) this.unavailable = true;
        return this.context = context;
    }

    private async start(context: WebAudioContext, playback: PreviewPlayback): Promise<void> {
        try {
            const buffer = await this.decoded(context, playback.path);
            if (this.playback !== playback) return;
            const source = context.createBufferSource();
            source.buffer = buffer;
            source.connect(context.destination);
            source.onended = () => this.ended(playback);
            playback.source = source;
            source.start();
        } catch (error) {
            if (this.playback === playback) this.playback = undefined;
            this.failures.set(playback.path, errorText(error));
        }
        this.changed();
    }

    private async decoded(context: WebAudioContext, path: string): Promise<WebAudioBuffer> {
        const bytes = await this.files.read(path);
        const buffer = await context.decodeAudioData(bytes.slice().buffer);
        this.durations.set(path, buffer.duration);
        return buffer;
    }

    private ended(playback: PreviewPlayback): void {
        if (this.playback !== playback) return;
        this.release();
        this.changed();
    }

    private release(): void {
        const source = this.playback?.source;
        this.playback = undefined;
        if (source === undefined) return;
        source.onended = null;
        source.stop();
        source.disconnect();
    }

    private changed(): void {
        for (const listener of [...this.listeners]) listener();
    }
}

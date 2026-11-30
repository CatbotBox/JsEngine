import type {LoopMode} from "./loopMode";

export const FIRST_CLIP_NAME = "";
const FIRST_CLIP_INDEX = 0;
const CAPITALIZED_LETTERS = 1;

export interface FrameClipTiming {
    readonly frameDurationsMs: readonly number[];
    readonly durationMs: number;
    readonly loop: LoopMode;
}

export interface NamedFrameClip extends FrameClipTiming {
    readonly name: string;
}

export interface FrameClipLookup {
    clipNamed(nameOrEmpty: string): FrameClipTiming | undefined;
}

export function frameAnimationLabel(noun: string, sourcePathOrUndefined: string | undefined): string {
    if (sourcePathOrUndefined === undefined) return `Unsaved ${noun}`;
    return `${noun.slice(0, CAPITALIZED_LETTERS).toUpperCase()}${noun.slice(CAPITALIZED_LETTERS)} "${sourcePathOrUndefined}"`;
}

function isPositiveDuration(value: number): boolean {
    return Number.isFinite(value) && value > 0;
}

export function frameClipDurationMs(clipLabel: string, frameCount: number, frameDurationsMs: readonly number[]): number {
    if (frameCount === 0) throw new Error(`${clipLabel}: needs at least one frame`);
    if (frameDurationsMs.length !== frameCount) throw new Error(`${clipLabel}: has ${frameCount} frames but ${frameDurationsMs.length} frame durations`);
    const badIndex = frameDurationsMs.findIndex(duration => !isPositiveDuration(duration));
    if (badIndex >= 0) throw new Error(`${clipLabel}: frame duration ${badIndex} must be a finite number of ms > 0, got ${frameDurationsMs[badIndex]}`);
    return frameDurationsMs.reduce((total, duration) => total + duration, 0);
}

export abstract class FrameAnimation<Clip extends NamedFrameClip> implements FrameClipLookup {
    public readonly clips: readonly Clip[];
    public readonly sourcePath: string | undefined;
    private readonly clipsByName: ReadonlyMap<string, Clip>;

    protected constructor(clips: readonly Clip[], sourcePath: string | undefined, noun: string) {
        if (clips.length === 0) throw new Error(`${frameAnimationLabel(noun, sourcePath)}: needs at least one clip`);
        const clipsByName = new Map<string, Clip>();
        for (const clip of clips) {
            if (clipsByName.has(clip.name)) throw new Error(`${frameAnimationLabel(noun, sourcePath)}: has two clips named "${clip.name}"`);
            clipsByName.set(clip.name, clip);
        }
        this.clips = Object.freeze([...clips]);
        this.sourcePath = sourcePath;
        this.clipsByName = clipsByName;
    }

    public get clipNames(): string[] {
        return this.clips.map(clip => clip.name);
    }

    public clipNamed(nameOrEmpty: string): Clip | undefined {
        if (nameOrEmpty === FIRST_CLIP_NAME) return this.clips[FIRST_CLIP_INDEX];
        return this.clipsByName.get(nameOrEmpty);
    }
}

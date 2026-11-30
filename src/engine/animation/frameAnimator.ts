import {Component} from "../core/component";
import type {FrameClipLookup, FrameClipTiming} from "./frameAnimation";
import {clipFrameAt, isClipFinished, wrappedClipTimeMs} from "./spriteAnimationTiming";

export const FRAME_ANIMATION_PRIORITY = 200;

export interface FrameAnimatorPlayOptions {
    readonly restart?: boolean;
}

export interface FrameAnimationSummary {
    readonly sourcePath: string | undefined;
    readonly clipNames: readonly string[];
}

const KEEP_PLAYING: FrameAnimatorPlayOptions = {};
const START_MS = 0;
const FIRST_FRAME = 0;

export abstract class FrameAnimator extends Component {
    public abstract animation: FrameClipLookup | undefined;
    public clip: string;
    public speed = 1;
    public playing = true;
    public timeMs = START_MS;
    public frame = FIRST_FRAME;

    protected constructor(clip: string) {
        super();
        this.clip = clip;
    }

    public play(clip: string, options: FrameAnimatorPlayOptions = KEEP_PLAYING): void {
        const changed = clip !== this.clip;
        this.clip = clip;
        this.playing = true;
        if (changed || options.restart === true) this.timeMs = this.startMs();
    }

    public stop(): void {
        this.playing = false;
    }

    private startMs(): number {
        if (this.speed >= 0) return START_MS;
        return this.animation?.clipNamed(this.clip)?.durationMs ?? START_MS;
    }
}

export function advanceFrameAnimator(animator: FrameAnimator, clip: FrameClipTiming, stepMs: number): number {
    const speed = animator.speed;
    let timeMs = animator.timeMs;
    if (animator.playing) timeMs += stepMs * speed;
    timeMs = wrappedClipTimeMs(clip, timeMs);
    animator.timeMs = timeMs;
    if (isClipFinished(clip, timeMs, speed)) animator.playing = false;
    const frame = clipFrameAt(clip, timeMs);
    animator.frame = frame;
    return frame;
}

export function missingFrameTargetError(entityText: string, animatorName: string, targetName: string): Error {
    return new Error(`${entityText} has ${animatorName} but no ${targetName} to show its frames: add a ${targetName}`);
}

export function unknownClipError(entityText: string, clipName: string, noun: string, animation: FrameAnimationSummary): Error {
    const source = animation.sourcePath === undefined ? `an unsaved ${noun}` : `the ${noun} "${animation.sourcePath}"`;
    const clipNames = animation.clipNames.map(name => `"${name}"`).join(", ");
    return new Error(`${entityText} plays the clip "${clipName}", which ${source} does not have; its clips are ${clipNames}`);
}

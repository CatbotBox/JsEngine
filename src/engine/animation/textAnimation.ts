import {FrameAnimation, frameClipDurationMs} from "./frameAnimation";
import type {NamedFrameClip} from "./frameAnimation";
import type {LoopMode} from "./loopMode";
import type {TextAnimationSource} from "./textAnimationFile";

export const TEXT_ANIMATION_NOUN = "text animation";

export type TextAnimationFrame = readonly string[];

export class TextAnimationClip implements NamedFrameClip {
    public readonly name: string;
    public readonly frames: readonly TextAnimationFrame[];
    public readonly frameDurationsMs: readonly number[];
    public readonly loop: LoopMode;
    public readonly durationMs: number;

    public constructor(name: string, frames: readonly TextAnimationFrame[], frameDurationsMs: readonly number[], loop: LoopMode) {
        this.durationMs = frameClipDurationMs(`TextAnimationClip "${name}"`, frames.length, frameDurationsMs);
        this.name = name;
        this.frames = Object.freeze([...frames]);
        this.frameDurationsMs = Object.freeze([...frameDurationsMs]);
        this.loop = loop;
        Object.freeze(this);
    }
}

export class TextAnimation extends FrameAnimation<TextAnimationClip> {
    public constructor(clips: readonly TextAnimationClip[], sourcePath?: string) {
        super(clips, sourcePath, TEXT_ANIMATION_NOUN);
        Object.freeze(this);
    }
}

export function resolveTextAnimation(source: TextAnimationSource, sourcePath?: string): TextAnimation {
    const frames = source.frames.map(rows => Object.freeze([...rows]));
    const clips = source.clips.map(clip => new TextAnimationClip(clip.name, clip.frames.map(index => frames[index]), clip.frameDurationsMs, clip.loop));
    return new TextAnimation(clips, sourcePath);
}

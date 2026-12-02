import type {SpriteImage} from "../rendering/2d/spriteImage";
import {mirroredSpriteImageX} from "../rendering/2d/spriteImageTransforms";
import {FrameAnimation, frameAnimationLabel, frameClipDurationMs} from "./frameAnimation";
import type {NamedFrameClip} from "./frameAnimation";
import type {LoopMode} from "./loopMode";
import type {SpriteAnimationClipSource, SpriteAnimationSource} from "./spriteAnimationFile";
import {framesSlicer} from "./spriteFrameSlicers";
import type {FrameSlicer} from "./spriteFrameSlicers";

export const SPRITE_ANIMATION_NOUN = "sprite animation";

export class SpriteAnimationClip implements NamedFrameClip {
    public readonly name: string;
    public readonly frames: readonly SpriteImage[];
    public readonly frameDurationsMs: readonly number[];
    public readonly loop: LoopMode;
    public readonly durationMs: number;

    public constructor(name: string, frames: readonly SpriteImage[], frameDurationsMs: readonly number[], loop: LoopMode) {
        this.durationMs = frameClipDurationMs(`SpriteAnimationClip "${name}"`, frames.length, frameDurationsMs);
        this.name = name;
        this.frames = Object.freeze([...frames]);
        this.frameDurationsMs = Object.freeze([...frameDurationsMs]);
        this.loop = loop;
        Object.freeze(this);
    }
}

export class SpriteAnimation extends FrameAnimation<SpriteAnimationClip> {
    public constructor(clips: readonly SpriteAnimationClip[], sourcePath?: string) {
        super(clips, sourcePath, SPRITE_ANIMATION_NOUN);
        Object.freeze(this);
    }
}

class FrameResolver {
    private readonly frames = new Map<number, SpriteImage>();
    private readonly mirroredFrames = new Map<number, SpriteImage>();

    public constructor(private readonly slicer: FrameSlicer, private readonly label: string) {
    }

    public framesOf(clip: SpriteAnimationClipSource): SpriteImage[] {
        return clip.frames.map(index => clip.flipX ? this.mirroredFrame(clip, index) : this.frame(clip, index));
    }

    private frame(clip: SpriteAnimationClipSource, index: number): SpriteImage {
        let frame = this.frames.get(index);
        if (frame === undefined) {
            const frameCount = this.slicer.frameCount;
            if (index >= frameCount) throw new Error(`${this.label}: clip "${clip.name}" uses frame ${index}, but the source has ${frameCount} frames`);
            frame = this.slicer.frameAt(index);
            this.frames.set(index, frame);
        }
        return frame;
    }

    private mirroredFrame(clip: SpriteAnimationClipSource, index: number): SpriteImage {
        let frame = this.mirroredFrames.get(index);
        if (frame === undefined) {
            frame = mirroredSpriteImageX(this.frame(clip, index));
            this.mirroredFrames.set(index, frame);
        }
        return frame;
    }
}

export function resolveSpriteAnimation(source: SpriteAnimationSource, imageAt: (path: string) => SpriteImage, sourcePath?: string): SpriteAnimation {
    const label = frameAnimationLabel(SPRITE_ANIMATION_NOUN, sourcePath);
    const resolver = new FrameResolver(framesSlicer(source.source, imageAt, label), label);
    const clips = source.clips.map(clip => new SpriteAnimationClip(clip.name, resolver.framesOf(clip), clip.frameDurationsMs, clip.loop));
    return new SpriteAnimation(clips, sourcePath);
}

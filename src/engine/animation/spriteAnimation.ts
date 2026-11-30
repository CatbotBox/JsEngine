import type {SpriteImage} from "../rendering/2d/spriteImage";
import {mirroredSpriteImageX, spriteImageRegion} from "../rendering/2d/spriteImageTransforms";
import {FrameAnimation, frameAnimationLabel, frameClipDurationMs} from "./frameAnimation";
import type {NamedFrameClip} from "./frameAnimation";
import type {LoopMode} from "./loopMode";
import type {SpriteAnimationClipSource, SpriteAnimationSource, SpriteImageListSource, SpriteSheetSource} from "./spriteAnimationFile";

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

interface FrameSlicer {
    readonly frameCount: number;

    frameAt(index: number): SpriteImage;
}

function sheetSlicer(source: SpriteSheetSource, sheet: SpriteImage, label: string): FrameSlicer {
    const {frameWidth, frameHeight, spacing, margin} = source;
    const columns = Math.floor((sheet.sizeX - 2 * margin + spacing) / (frameWidth + spacing));
    const rows = Math.floor((sheet.sizeY - 2 * margin + spacing) / (frameHeight + spacing));
    if (columns <= 0 || rows <= 0) {
        throw new Error(`${label}: the ${sheet.sizeX}x${sheet.sizeY} sheet "${source.sheet}" holds no ${frameWidth}x${frameHeight} frame with margin ${margin} and spacing ${spacing}`);
    }
    return {
        frameCount: columns * rows,
        frameAt: index => spriteImageRegion(
            sheet,
            margin + (index % columns) * (frameWidth + spacing),
            margin + Math.floor(index / columns) * (frameHeight + spacing),
            frameWidth,
            frameHeight,
        ),
    };
}

function imageListSlicer(source: SpriteImageListSource, imageAt: (path: string) => SpriteImage): FrameSlicer {
    const images = source.images.map(imageAt);
    return {frameCount: images.length, frameAt: index => images[index]};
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
    const frames = source.source;
    const slicer = "sheet" in frames ? sheetSlicer(frames, imageAt(frames.sheet), label) : imageListSlicer(frames, imageAt);
    const resolver = new FrameResolver(slicer, label);
    const clips = source.clips.map(clip => new SpriteAnimationClip(clip.name, resolver.framesOf(clip), clip.frameDurationsMs, clip.loop));
    return new SpriteAnimation(clips, sourcePath);
}

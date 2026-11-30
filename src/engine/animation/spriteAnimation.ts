import type {SpriteImage} from "../rendering/2d/spriteImage";
import {mirroredSpriteImageX, spriteImageRegion} from "../rendering/2d/spriteImageTransforms";
import type {LoopMode} from "./loopMode";
import type {SpriteAnimationClipSource, SpriteAnimationSource, SpriteImageListSource, SpriteSheetSource} from "./spriteAnimationFile";

export const FIRST_CLIP_NAME = "";
const UNSAVED_LABEL = "Unsaved sprite animation";
const FIRST_CLIP_INDEX = 0;

function animationLabelOf(sourcePathOrUndefined: string | undefined): string {
    return sourcePathOrUndefined === undefined ? UNSAVED_LABEL : `Sprite animation "${sourcePathOrUndefined}"`;
}

function isPositiveDuration(value: number): boolean {
    return Number.isFinite(value) && value > 0;
}

export class SpriteAnimationClip {
    public readonly name: string;
    public readonly frames: readonly SpriteImage[];
    public readonly frameDurationsMs: readonly number[];
    public readonly loop: LoopMode;
    public readonly durationMs: number;

    public constructor(name: string, frames: readonly SpriteImage[], frameDurationsMs: readonly number[], loop: LoopMode) {
        if (frames.length === 0) throw new Error(`SpriteAnimationClip "${name}": needs at least one frame`);
        if (frameDurationsMs.length !== frames.length) {
            throw new Error(`SpriteAnimationClip "${name}": has ${frames.length} frames but ${frameDurationsMs.length} frame durations`);
        }
        const badIndex = frameDurationsMs.findIndex(duration => !isPositiveDuration(duration));
        if (badIndex >= 0) throw new Error(`SpriteAnimationClip "${name}": frame duration ${badIndex} must be a finite number of ms > 0, got ${frameDurationsMs[badIndex]}`);
        this.name = name;
        this.frames = Object.freeze([...frames]);
        this.frameDurationsMs = Object.freeze([...frameDurationsMs]);
        this.loop = loop;
        this.durationMs = frameDurationsMs.reduce((total, duration) => total + duration, 0);
        Object.freeze(this);
    }
}

export class SpriteAnimation {
    public readonly clips: readonly SpriteAnimationClip[];
    public readonly sourcePath: string | undefined;
    private readonly clipsByName: ReadonlyMap<string, SpriteAnimationClip>;

    public constructor(clips: readonly SpriteAnimationClip[], sourcePath?: string) {
        if (clips.length === 0) throw new Error(`${animationLabelOf(sourcePath)}: needs at least one clip`);
        const clipsByName = new Map<string, SpriteAnimationClip>();
        for (const clip of clips) {
            if (clipsByName.has(clip.name)) throw new Error(`${animationLabelOf(sourcePath)}: has two clips named "${clip.name}"`);
            clipsByName.set(clip.name, clip);
        }
        this.clips = Object.freeze([...clips]);
        this.sourcePath = sourcePath;
        this.clipsByName = clipsByName;
        Object.freeze(this);
    }

    public get clipNames(): string[] {
        return this.clips.map(clip => clip.name);
    }

    public clipNamed(nameOrEmpty: string): SpriteAnimationClip | undefined {
        if (nameOrEmpty === FIRST_CLIP_NAME) return this.clips[FIRST_CLIP_INDEX];
        return this.clipsByName.get(nameOrEmpty);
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
    const label = animationLabelOf(sourcePath);
    const frames = source.source;
    const slicer = "sheet" in frames ? sheetSlicer(frames, imageAt(frames.sheet), label) : imageListSlicer(frames, imageAt);
    const resolver = new FrameResolver(slicer, label);
    const clips = source.clips.map(clip => new SpriteAnimationClip(clip.name, resolver.framesOf(clip), clip.frameDurationsMs, clip.loop));
    return new SpriteAnimation(clips, sourcePath);
}

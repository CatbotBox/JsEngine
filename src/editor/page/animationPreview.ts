import type {DecodedImage} from "../../engine/assets/image/decodedImage";
import {LoopMode} from "../../engine/animation/loopMode";
import {resolveSpriteAnimation} from "../../engine/animation/spriteAnimation";
import {parseSpriteAnimationFile, spriteAnimationImagePaths} from "../../engine/animation/spriteAnimationFile";
import type {SpriteAnimationSource} from "../../engine/animation/spriteAnimationFile";
import {clipFrameAt, isClipFinished, wrappedClipTimeMs} from "../../engine/animation/spriteAnimationTiming";
import {resolveTextAnimation} from "../../engine/animation/textAnimation";
import type {TextAnimationFrame} from "../../engine/animation/textAnimation";
import {parseTextAnimationFile} from "../../engine/animation/textAnimationFile";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {
    ANIMATION_CLIP_HOOK,
    ANIMATION_FRAME_HOOK,
    ANIMATION_PLAYBACK_HOOK,
    ANIMATION_PREVIEW_HOOK,
} from "../project/editorUiHooks";
import {createButton, createElement} from "./dom";
import {paintImage} from "./meshPreview";
import {decodeProjectImage} from "../model/projectImages";
import {errorText} from "../../engine/debugging/errorText";

export type AnimationPreviewFact = readonly [label: string, value: string];

export interface AnimationPreviewContent {
    readonly facts: readonly AnimationPreviewFact[];
    readonly element: HTMLElement;
}

export interface AnimationPreviewClip<Frame> {
    readonly name: string;
    readonly frames: readonly Frame[];
    readonly frameDurationsMs: readonly number[];
    readonly durationMs: number;
    readonly loop: LoopMode;
}

export interface AnimationClipChoice<Frame> {
    readonly clip: AnimationPreviewClip<Frame>;
    readonly flipX: boolean;
}

export interface AnimationFrameStage<Frame> {
    readonly element: HTMLElement;

    show(frame: Frame): void;
}

export type AnimationPlayback = "playing" | "paused";

export const ANIMATION_PREVIEW_CLASS_NAME = "animation-preview";
export const ANIMATION_CLIP_LIST_CLASS_NAME = "animation-preview-clips";
export const ANIMATION_CLIP_ROW_CLASS_NAME = "animation-preview-clip";
export const ANIMATION_CONTROLS_CLASS_NAME = "animation-preview-controls";
export const ANIMATION_PLAYBACK_CLASS_NAME = "animation-preview-playback";
export const ANIMATION_FRAME_READOUT_CLASS_NAME = "animation-preview-frame";
export const SPRITE_ANIMATION_STAGE_CLASS_NAME = "project-preview-image animation-preview-stage";
export const TEXT_ANIMATION_STAGE_CLASS_NAME = "project-preview-text animation-preview-stage";
export const SPRITE_STAGE_HOOK_VALUE = "sprite";
export const TEXT_STAGE_HOOK_VALUE = "text";
export const SELECTED_CLIP_CLASS = "selected";
export const FLIP_X_MARK_TEXT = "flipX";
export const PLAY_TEXT = "Play";
export const PAUSE_TEXT = "Pause";

const PLAYBACK_SPEED = 1;
const START_TIME_MS = 0;
const FIRST_CLIP_INDEX = 0;
const FIRST_FRAME_INDEX = 0;
const NO_FRAME_SHOWN = -1;
const DISPLAYED_FRAME_OFFSET = 1;
const DURATION_DECIMALS = 1;
const SINGLE_FRAME_COUNT = 1;
const ROW_SEPARATOR = "\n";
const ARIA_SELECTED = "aria-selected";
const LISTBOX_ROLE = "listbox";
const OPTION_ROLE = "option";
const PLAY_TITLE = "Play the selected clip";
const PAUSE_TITLE = "Pause the selected clip";
const TEXT_FRAMES_FLIP_X = false;

function formatDurationMs(durationMs: number): string {
    return `${Number(durationMs.toFixed(DURATION_DECIMALS))} ms`;
}

function framesText(count: number): string {
    return count === SINGLE_FRAME_COUNT ? `${count} frame` : `${count} frames`;
}

export class AnimationPreview<Frame> {
    public readonly element: HTMLElement;
    private readonly rows: HTMLElement[] = [];
    private readonly playbackButton: HTMLButtonElement;
    private readonly frameReadout: HTMLElement;
    private selectedIndex = FIRST_CLIP_INDEX;
    private timeMs = START_TIME_MS;
    private lastFrameStampMs: number | undefined;
    private shownFrame = NO_FRAME_SHOWN;
    private playing = false;
    private framePending = false;

    public constructor(
        document: Document,
        private readonly choices: readonly AnimationClipChoice<Frame>[],
        private readonly stage: AnimationFrameStage<Frame>,
        private readonly isShown: () => boolean,
    ) {
        this.element = createElement(document, "div", ANIMATION_PREVIEW_CLASS_NAME);
        const list = createElement(document, "ul", ANIMATION_CLIP_LIST_CLASS_NAME);
        list.setAttribute("role", LISTBOX_ROLE);
        choices.forEach((choice, index) => {
            const row = this.clipRow(document, choice);
            row.addEventListener("click", () => this.select(index));
            this.rows.push(row);
            list.append(row);
        });
        this.playbackButton = createButton(document, {className: ANIMATION_PLAYBACK_CLASS_NAME, text: PLAY_TEXT, title: PLAY_TITLE, onClick: () => this.togglePlayback()});
        this.frameReadout = createElement(document, "span", ANIMATION_FRAME_READOUT_CLASS_NAME);
        const controls = createElement(document, "div", ANIMATION_CONTROLS_CLASS_NAME);
        controls.append(this.playbackButton, this.frameReadout);
        this.element.append(list, stage.element, controls);
        this.select(FIRST_CLIP_INDEX);
    }

    public get playback(): AnimationPlayback {
        return this.playing ? "playing" : "paused";
    }

    public select(index: number): void {
        this.selectedIndex = index;
        this.rows.forEach((row, rowIndex) => {
            const selected = rowIndex === index;
            row.classList.toggle(SELECTED_CLIP_CLASS, selected);
            row.setAttribute(ARIA_SELECTED, String(selected));
        });
        this.timeMs = START_TIME_MS;
        this.shownFrame = NO_FRAME_SHOWN;
        this.showFrame(FIRST_FRAME_INDEX);
        this.play();
    }

    public play(): void {
        if (isClipFinished(this.clip, wrappedClipTimeMs(this.clip, this.timeMs), PLAYBACK_SPEED)) {
            this.timeMs = START_TIME_MS;
            this.showFrame(FIRST_FRAME_INDEX);
        }
        this.lastFrameStampMs = undefined;
        this.setPlaying(this.requestFrame());
    }

    public pause(): void {
        this.setPlaying(false);
    }

    private get clip(): AnimationPreviewClip<Frame> {
        return this.choices[this.selectedIndex].clip;
    }

    private togglePlayback(): void {
        if (this.playing) this.pause();
        else this.play();
    }

    private setPlaying(playing: boolean): void {
        this.playing = playing;
        this.playbackButton.setAttribute(ANIMATION_PLAYBACK_HOOK, this.playback);
        this.playbackButton.textContent = playing ? PAUSE_TEXT : PLAY_TEXT;
        this.playbackButton.title = playing ? PAUSE_TITLE : PLAY_TITLE;
    }

    private requestFrame(): boolean {
        if (this.framePending) return true;
        const window = this.element.ownerDocument.defaultView;
        if (window === null || typeof window.requestAnimationFrame !== "function") return false;
        this.framePending = true;
        window.requestAnimationFrame(stampMs => this.advance(stampMs));
        return true;
    }

    private advance(stampMs: number): void {
        this.framePending = false;
        if (!this.playing) return;
        if (!this.isShown() || !this.element.isConnected) {
            this.pause();
            return;
        }
        if (this.lastFrameStampMs !== undefined) this.timeMs += stampMs - this.lastFrameStampMs;
        this.lastFrameStampMs = stampMs;
        const clip = this.clip;
        this.timeMs = wrappedClipTimeMs(clip, this.timeMs);
        this.showFrame(clipFrameAt(clip, this.timeMs));
        if (isClipFinished(clip, this.timeMs, PLAYBACK_SPEED)) this.pause();
        else this.requestFrame();
    }

    private showFrame(index: number): void {
        if (index === this.shownFrame) return;
        this.shownFrame = index;
        const clip = this.clip;
        this.stage.show(clip.frames[index]);
        this.frameReadout.setAttribute(ANIMATION_FRAME_HOOK, String(index));
        this.frameReadout.textContent = `frame ${index + DISPLAYED_FRAME_OFFSET} / ${clip.frames.length}`;
    }

    private clipRow(document: Document, choice: AnimationClipChoice<Frame>): HTMLElement {
        const clip = choice.clip;
        const row = createElement(document, "li", ANIMATION_CLIP_ROW_CLASS_NAME);
        row.setAttribute("role", OPTION_ROLE);
        row.setAttribute(ANIMATION_CLIP_HOOK, clip.name);
        row.append(
            createElement(document, "span", "animation-clip-name", clip.name),
            createElement(document, "span", "animation-clip-frames", framesText(clip.frames.length)),
            createElement(document, "span", "animation-clip-duration", formatDurationMs(clip.durationMs)),
            createElement(document, "span", "animation-clip-loop", LoopMode[clip.loop]),
        );
        if (choice.flipX) row.append(createElement(document, "span", "animation-clip-flip", FLIP_X_MARK_TEXT));
        return row;
    }
}

class SpriteFrameStage implements AnimationFrameStage<SpriteImage> {
    public readonly element: HTMLCanvasElement;

    public constructor(document: Document) {
        this.element = createElement(document, "canvas", SPRITE_ANIMATION_STAGE_CLASS_NAME);
        this.element.setAttribute(ANIMATION_PREVIEW_HOOK, SPRITE_STAGE_HOOK_VALUE);
    }

    public show(frame: SpriteImage): void {
        paintImage(this.element, {width: frame.sizeX, height: frame.sizeY, rgba: frame.rgba});
    }
}

class TextFrameStage implements AnimationFrameStage<TextAnimationFrame> {
    public readonly element: HTMLPreElement;

    public constructor(document: Document) {
        this.element = createElement(document, "pre", TEXT_ANIMATION_STAGE_CLASS_NAME);
        this.element.setAttribute(ANIMATION_PREVIEW_HOOK, TEXT_STAGE_HOOK_VALUE);
    }

    public show(frame: TextAnimationFrame): void {
        this.element.textContent = frame.join(ROW_SEPARATOR);
    }
}

async function readSpriteImage(files: ProjectFileSystem, animationPath: string, imagePath: string): Promise<SpriteImage> {
    let bytes: Uint8Array;
    try {
        bytes = await files.read(imagePath);
    } catch (error) {
        throw new Error(`${animationPath}: cannot read image "${imagePath}": ${errorText(error)}`);
    }
    let decoded: DecodedImage | undefined;
    try {
        decoded = decodeProjectImage(imagePath, bytes);
    } catch (error) {
        throw new Error(`${animationPath}: cannot decode image "${imagePath}": ${errorText(error)}`);
    }
    if (decoded === undefined) throw new Error(`${animationPath}: "${imagePath}" is not an image the editor can decode`);
    return SpriteImage.fromPixels(decoded.width, decoded.height, decoded.rgba);
}

async function readSpriteImages(files: ProjectFileSystem, animationPath: string, source: SpriteAnimationSource): Promise<ReadonlyMap<string, SpriteImage>> {
    const paths = [...new Set(spriteAnimationImagePaths(source))];
    const images = await Promise.all(paths.map(path => readSpriteImage(files, animationPath, path)));
    return new Map(paths.map((path, index) => [path, images[index]]));
}

function spriteSourceFacts(source: SpriteAnimationSource): AnimationPreviewFact[] {
    const frames = source.source;
    if ("regions" in frames) return [["Sheet", frames.sheet], ["Regions", String(frames.regions.length)]];
    if ("sheet" in frames) return [["Sheet", frames.sheet], ["Frame size", `${frames.frameWidth} × ${frames.frameHeight}`]];
    return [["Images", String(frames.images.length)]];
}

export async function loadSpriteAnimationPreview(document: Document, files: ProjectFileSystem, path: string, isShown: () => boolean): Promise<AnimationPreviewContent> {
    const source = parseSpriteAnimationFile(await files.readText(path), path);
    const images = await readSpriteImages(files, path, source);
    const animation = resolveSpriteAnimation(source, imagePath => {
        const image = images.get(imagePath);
        if (image === undefined) throw new Error(`${path}: image "${imagePath}" was not loaded`);
        return image;
    }, path);
    const choices = animation.clips.map((clip, index) => ({clip, flipX: source.clips[index].flipX}));
    const preview = new AnimationPreview(document, choices, new SpriteFrameStage(document), isShown);
    return {facts: spriteSourceFacts(source), element: preview.element};
}

export async function loadTextAnimationPreview(document: Document, files: ProjectFileSystem, path: string, isShown: () => boolean): Promise<AnimationPreviewContent> {
    const source = parseTextAnimationFile(await files.readText(path), path);
    const animation = resolveTextAnimation(source, path);
    const choices = animation.clips.map(clip => ({clip, flipX: TEXT_FRAMES_FLIP_X}));
    const preview = new AnimationPreview(document, choices, new TextFrameStage(document), isShown);
    return {facts: [["Frames", String(source.frames.length)]], element: preview.element};
}

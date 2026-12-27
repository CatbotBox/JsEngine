import {Resource} from "../../../engine/core";
import type {Color} from "../../../engine/rendering/color";
import type {World} from "../../../engine/core";
import {ReadyPicture} from "./readyPicture";
import type {SpritePixelSource} from "./readyPicture";

export const READY_PICTURES_MAX_BYTES = 64 * 1024 * 1024;
const PIXEL_BYTES = 4;
const RUN_BYTES = 6;
const FRAMES_BEFORE_KEEPING = 3;
const LOOKS_WATCHED_PER_IMAGE = 8;
const FRAMES_KEPT_UNUSED = 300;
const PIXELS_PREPARED_PER_FRAME = 250_000;
const WIDTH_STEP = 2 ** 24;
const MAX_WIDTH_PX = 2 ** 16;
const NO_FRAME = -1;

interface WatchedLook {
    key: number;
    framesDrawn: number;
    lastDrawnFrame: number;
}

class PicturesOfImage {
    public readonly ready = new Map<number, ReadyPicture>();
    private readonly watched: WatchedLook[] = [];

    public drawnOften(key: number, frame: number): boolean {
        let longestUnused: WatchedLook | undefined;
        for (const look of this.watched) {
            if (look.key === key) {
                if (look.lastDrawnFrame !== frame) look.framesDrawn++;
                look.lastDrawnFrame = frame;
                if (look.framesDrawn < FRAMES_BEFORE_KEEPING) return false;
                look.framesDrawn = 0;
                return true;
            }
            if (longestUnused === undefined || look.lastDrawnFrame < longestUnused.lastDrawnFrame) longestUnused = look;
        }
        if (this.watched.length < LOOKS_WATCHED_PER_IMAGE) this.watched.push({key, framesDrawn: 1, lastDrawnFrame: frame});
        else if (longestUnused!.lastDrawnFrame !== frame) {
            longestUnused!.key = key;
            longestUnused!.framesDrawn = 1;
            longestUnused!.lastDrawnFrame = frame;
        }
        return false;
    }
}

interface KeptPicture {
    readonly picture: ReadyPicture;
    readonly key: number;
    readonly siblings: Map<number, ReadyPicture>;
}

export class ReadyPictures extends Resource {
    private readonly images = new WeakMap<SpritePixelSource, PicturesOfImage>();
    private kept: KeptPicture[] = [];
    private keptBytes = 0;
    private frame = NO_FRAME;
    private preparedPixels = 0;
    private fullInFrame = NO_FRAME;

    public constructor(private readonly maxBytes: number = READY_PICTURES_MAX_BYTES) {
        super();
    }

    public get bytes(): number {
        return this.keptBytes;
    }

    public beginFrame(frame: number): void {
        if (frame === this.frame) return;
        this.frame = frame;
        this.preparedPixels = 0;
        if (frame % FRAMES_KEPT_UNUSED === 0) this.dropUnusedSince(frame - FRAMES_KEPT_UNUSED);
    }

    public pictureOrUndefined(image: SpritePixelSource, widthPx: number, tint: Color): ReadyPicture | undefined {
        if (widthPx >= MAX_WIDTH_PX) return undefined;
        let pictures = this.images.get(image);
        if (pictures === undefined) this.images.set(image, pictures = new PicturesOfImage());
        const key = tint + widthPx * WIDTH_STEP, ready = pictures.ready.get(key);
        const picture = ready ?? (pictures.drawnOften(key, this.frame) ? this.keep(image, pictures, key, widthPx, tint) : undefined);
        if (picture !== undefined) picture.lastDrawnFrame = this.frame;
        return picture;
    }

    private keep(image: SpritePixelSource, pictures: PicturesOfImage, key: number, widthPx: number, tint: Color): ReadyPicture | undefined {
        const pixels = widthPx * image.sizeY;
        if (this.preparedPixels > 0 && this.preparedPixels + pixels > PIXELS_PREPARED_PER_FRAME) return undefined;
        if (!this.roomFor(pixels * (PIXEL_BYTES + RUN_BYTES))) return undefined;
        const picture = new ReadyPicture(image, widthPx, tint);
        this.preparedPixels += pixels;
        this.keptBytes += picture.bytes;
        this.kept.push({picture, key, siblings: pictures.ready});
        pictures.ready.set(key, picture);
        return picture;
    }

    private roomFor(bytes: number): boolean {
        if (this.keptBytes + bytes <= this.maxBytes) return true;
        if (this.fullInFrame === this.frame) return false;
        this.kept.sort((a, b) => b.picture.lastDrawnFrame - a.picture.lastDrawnFrame);
        while (this.keptBytes + bytes > this.maxBytes && this.kept.length > 0 && this.kept[this.kept.length - 1].picture.lastDrawnFrame < this.frame - 1) {
            this.forget(this.kept.pop()!);
        }
        const fits = this.keptBytes + bytes <= this.maxBytes;
        if (!fits) this.fullInFrame = this.frame;
        return fits;
    }

    private dropUnusedSince(frame: number): void {
        this.kept = this.kept.filter(kept => {
            const used = kept.picture.lastDrawnFrame >= frame;
            if (!used) this.forget(kept);
            return used;
        });
    }

    private forget({picture, key, siblings}: KeptPicture): void {
        siblings.delete(key);
        this.keptBytes -= picture.bytes;
    }
}

export function readyPicturesOf(world: World): ReadyPictures {
    const pictures = world.resources.getOrCreate(ReadyPictures);
    pictures.beginFrame(world.time.frameCount);
    return pictures;
}

import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {Sprite, SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;
const ALPHA_OFFSET = 3;
const GREEN_OFFSET = 1;
const BLUE_OFFSET = 2;
const TRANSPARENT_ALPHA = 0;
const FULL_CHANNEL = 255;
const NOT_FOUND = -1;

export class HitFlashes extends Resource {
    public readonly entities: Entity[] = [];
    public readonly remainingMs: number[] = [];
    private readonly _silhouettes = new WeakMap<SpriteImage, SpriteImage>();
    private readonly _restImages = new WeakMap<SpriteImage, SpriteImage>();

    public isFlashImage(image: SpriteImage | undefined): boolean {
        return image !== undefined && this._restImages.has(image);
    }

    public restImageOf(image: SpriteImage): SpriteImage {
        return this._restImages.get(image) ?? image;
    }

    public flash(entity: Entity, sprite: Sprite, durationMs: number): void {
        const image = sprite.image;
        if (image !== undefined && !this.isFlashImage(image)) sprite.image = this.silhouetteOf(image);
        sprite.tint = WHITE_RGB;
        const index = this.entities.indexOf(entity);
        if (index !== NOT_FOUND) {
            this.remainingMs[index] = durationMs;
            return;
        }
        this.entities.push(entity);
        this.remainingMs.push(durationMs);
    }

    public removeAt(index: number): void {
        const last = this.entities.length - 1;
        this.entities[index] = this.entities[last];
        this.remainingMs[index] = this.remainingMs[last];
        this.entities.length = last;
        this.remainingMs.length = last;
    }

    private silhouetteOf(image: SpriteImage): SpriteImage {
        const cached = this._silhouettes.get(image);
        if (cached !== undefined) return cached;
        const rgba = image.rgba.slice();
        for (let i = 0; i < rgba.length; i += RGBA_BYTES) {
            if (rgba[i + ALPHA_OFFSET] === TRANSPARENT_ALPHA) continue;
            rgba[i] = FULL_CHANNEL;
            rgba[i + GREEN_OFFSET] = FULL_CHANNEL;
            rgba[i + BLUE_OFFSET] = FULL_CHANNEL;
        }
        const silhouette = SpriteImage.fromPixels(image.sizeX, image.sizeY, rgba, image.pixelsPerUnit);
        this._silhouettes.set(image, silhouette);
        this._restImages.set(silhouette, image);
        return silhouette;
    }
}

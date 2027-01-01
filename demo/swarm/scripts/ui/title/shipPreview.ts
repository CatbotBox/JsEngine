import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import type {ShipModel} from "../../../generated/resources";
import {headingFrameOf} from "../../looks/turning";
import {drawsInCells} from "../look/uiSpace";

const RGBA_BYTES = 4;
const UNSCALED = 1;
const ONE_PIXEL = 1;
const PREVIEW_HEADING_RAD = -FULL_TURN_RAD / 4;
const PREVIEW_FRAME = 0;

export interface PreviewSize {
    readonly width: number;
    readonly height: number;
}

function enlarged(image: SpriteImage, scale: number): SpriteImage {
    const width = image.sizeX * scale, height = image.sizeY * scale, source = image.rgba, rgba = new Uint8Array(width * height * RGBA_BYTES);
    for (let y = 0; y < height; y++) {
        const sourceRow = Math.floor(y / scale) * image.sizeX;
        for (let x = 0; x < width; x++) {
            const from = (sourceRow + Math.floor(x / scale)) * RGBA_BYTES, to = (y * width + x) * RGBA_BYTES;
            for (let channel = 0; channel < RGBA_BYTES; channel++) rgba[to + channel] = source[from + channel];
        }
    }
    return SpriteImage.fromPixels(width, height, rgba, image.pixelsPerUnit);
}

export class ShipPreviewImages extends Resource {
    private readonly _enlarged = new WeakMap<SpriteImage, SpriteImage>();

    public enlargedOf(image: SpriteImage, scale: number): SpriteImage {
        if (scale <= UNSCALED) return image;
        const cached = this._enlarged.get(image);
        if (cached !== undefined && cached.sizeX === image.sizeX * scale) return cached;
        const created = enlarged(image, scale);
        this._enlarged.set(image, created);
        return created;
    }
}

export function shipPreviewImageOf(world: World, ship: ShipModel, cellsScale: number): SpriteImage | undefined {
    if (drawsInCells(world)) return ship.sprite === undefined ? undefined : world.resources.getOrCreate(ShipPreviewImages).enlargedOf(ship.sprite, cellsScale);
    const clips = ship.art?.clips;
    return clips === undefined ? ship.sprite : clips[headingFrameOf(PREVIEW_HEADING_RAD, clips.length)].frames[PREVIEW_FRAME];
}

export function containedPreviewSize(image: Pick<SpriteImage, "widthUnits" | "heightUnits" | "pixelsPerUnit">, frame: PreviewSize, maxScale: number, pixelsPerColumn: number): PreviewSize {
    const {widthUnits, heightUnits, pixelsPerUnit} = image;
    const fitting = Math.min(maxScale, frame.width / widthUnits, frame.height * SCREEN_UNIT_HEIGHT_PER_WIDTH / heightUnits);
    const pixelsPerImagePixel = Math.max(ONE_PIXEL, Math.floor(fitting * pixelsPerColumn / pixelsPerUnit)), scale = pixelsPerImagePixel * pixelsPerUnit / pixelsPerColumn;
    return {width: widthUnits * scale, height: heightUnits * scale / SCREEN_UNIT_HEIGHT_PER_WIDTH};
}

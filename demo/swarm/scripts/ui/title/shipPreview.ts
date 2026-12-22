import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";

const SCALE_STEPS_PER_UNIT = 4;

export interface PreviewSize {
    readonly width: number;
    readonly height: number;
}

export function containedPreviewSize(image: SpriteImage, frame: PreviewSize, maxScale: number): PreviewSize {
    const fitting = Math.min(maxScale, frame.width / image.sizeX, frame.height * SCREEN_UNIT_HEIGHT_PER_WIDTH / image.sizeY);
    const stepped = Math.floor(fitting * SCALE_STEPS_PER_UNIT) / SCALE_STEPS_PER_UNIT, scale = stepped > 0 ? stepped : fitting;
    return {width: image.sizeX * scale, height: image.sizeY * scale / SCREEN_UNIT_HEIGHT_PER_WIDTH};
}

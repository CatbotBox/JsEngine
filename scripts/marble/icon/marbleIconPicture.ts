import type {SquareImage} from "../../../src/toolchain/build/squareImage";
import {clamp01} from "../boards/noise";
import type {Rgb} from "../boards/surfaceImage";
import type {Point3} from "../meshWriter";
import {dot} from "../vectors";
import {glassMarbleColor} from "./glassMarble";
import {boardHit, FLOOR_COLOR, MARBLE_CENTRE} from "./iconBoard";
import type {IconBoard} from "./iconBoard";
import {moved, normalized, viewFrom} from "./iconView";
import type {IconLight, IconView} from "./iconView";

export interface MarbleIconLayout {
    readonly sizePx: number;
    readonly unitsAcross: number;
    readonly middle: Point3;
    readonly board: IconBoard;
}

const RGBA_CHANNELS = 4;
const CHANNEL_MAX = 255;
const HALF = 0.5;
const CAMERA_UNITS = 12;
const TO_CAMERA = normalized([0.08, 1.35, 1]);
const SUN: Rgb = [0.9, 0.836, 0.731];
const AMBIENT: Rgb = [0.331, 0.349, 0.42];
const TO_SUN = normalized([-0.62, 1.25, -0.28]);
const LIGHT: IconLight = {toSun: TO_SUN, sun: SUN, ambient: AMBIENT};
const MARBLE_AXIS = normalized([0.25, 1.1, 1.2]);

function marbleTurn(): readonly Point3[] {
    const {right, up, toCamera} = viewFrom(MARBLE_AXIS);
    return [right, toCamera, up];
}

function marbleDistance(origin: Point3, direction: Point3): number | undefined {
    const fromMarble = moved(origin, MARBLE_CENTRE, -1), along = -dot(fromMarble, direction), missedBySquared = dot(fromMarble, fromMarble) - along * along;
    return missedBySquared < 1 ? along - Math.sqrt(1 - missedBySquared) : undefined;
}

function colorAlong(origin: Point3, direction: Point3, view: IconView, board: IconBoard, turn: readonly Point3[]): Rgb {
    const hit = boardHit(origin, direction, board, LIGHT), marble = marbleDistance(origin, direction);
    if (marble === undefined || marble > hit.distance) return hit.color();
    const normal = moved(moved(origin, direction, marble), MARBLE_CENTRE, -1);
    return glassMarbleColor(normal, moved([0, 0, 0], direction, -1), view, LIGHT, FLOOR_COLOR, turn);
}

export function marbleIconPicture({sizePx, unitsAcross, middle, board}: MarbleIconLayout): SquareImage {
    const rgba = new Uint8Array(sizePx * sizePx * RGBA_CHANNELS), view = viewFrom(TO_CAMERA), turn = marbleTurn(), camera = moved(middle, TO_CAMERA, CAMERA_UNITS);
    for (let row = 0; row < sizePx; row++) {
        for (let column = 0; column < sizePx; column++) {
            const right = ((column + HALF) / sizePx - HALF) * unitsAcross, up = (HALF - (row + HALF) / sizePx) * unitsAcross;
            const target = moved(moved(middle, view.right, right), view.up, up), color = colorAlong(camera, normalized(moved(target, camera, -1)), view, board, turn);
            rgba.set([...color.map(channel => Math.round(clamp01(channel) * CHANNEL_MAX)), CHANNEL_MAX], (row * sizePx + column) * RGBA_CHANNELS);
        }
    }
    return {sizePx, rgba};
}

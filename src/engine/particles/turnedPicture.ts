import {FULL_TURN_RAD} from "../math/units";
import {SpriteImage} from "../rendering/2d/spriteImage";

const TURNS = 32;
const RGBA_BYTES = 4;
const NOT_TURNED = 0;
const PIXEL_CENTER = 0.5;

export type TurnDrawer = (angleRad: number) => SpriteImage;

const turnedPictures = new WeakMap<SpriteImage, (SpriteImage | undefined)[]>();
const turnDrawers = new WeakMap<SpriteImage, TurnDrawer>();

function turnedCopy(image: SpriteImage, angleRad: number): SpriteImage {
    const {sizeX, sizeY, rgba} = image, side = Math.ceil(Math.hypot(sizeX, sizeY)), turned = new Uint8Array(side * side * RGBA_BYTES);
    const right = Math.cos(angleRad), down = Math.sin(angleRad), middle = side / 2;
    for (let row = 0; row < side; row++) {
        for (let column = 0; column < side; column++) {
            const x = column + PIXEL_CENTER - middle, y = row + PIXEL_CENTER - middle;
            const fromX = Math.floor(x * right + y * down + sizeX / 2), fromY = Math.floor(y * right - x * down + sizeY / 2);
            if (fromX < 0 || fromY < 0 || fromX >= sizeX || fromY >= sizeY) continue;
            const from = (fromY * sizeX + fromX) * RGBA_BYTES;
            turned.set(rgba.subarray(from, from + RGBA_BYTES), (row * side + column) * RGBA_BYTES);
        }
    }
    return SpriteImage.fromPixels(side, side, turned, image.pixelsPerUnit);
}

export function drawTurnsOf(image: SpriteImage, draw: TurnDrawer): void {
    turnDrawers.set(image, draw);
}

export function turnedPicture(image: SpriteImage, angleRad: number): SpriteImage {
    const turn = ((Math.round(angleRad / FULL_TURN_RAD * TURNS) % TURNS) + TURNS) % TURNS;
    if (turn === NOT_TURNED) return image;
    let turned = turnedPictures.get(image);
    if (turned === undefined) turnedPictures.set(image, turned = []);
    const turnRad = turn / TURNS * FULL_TURN_RAD;
    return turned[turn] ??= turnDrawers.get(image)?.(turnRad) ?? turnedCopy(image, turnRad);
}

import type {SpriteImage} from "../rendering/2d/spriteImage";
import {TileKind} from "./tileSet";

const RGBA_BYTES = 4;
const ALPHA_BYTE = 3;
const NAME_START = "tile ";
const FIRST_NUMBER = 1;
const LETTER_RANGES = [["A", "Z"], ["a", "z"], ["0", "9"], ["À", "ɏ"], ["一", "鿿"]] as const;

function* freeLetters(): Generator<string> {
    for (const [first, last] of LETTER_RANGES) for (let code = first.codePointAt(0)!; code <= last.codePointAt(0)!; code++) yield String.fromCodePoint(code);
}

function hasPixels({sizeX, rgba}: SpriteImage, left: number, top: number, width: number, height: number): boolean {
    for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) if (rgba[(y * sizeX + x) * RGBA_BYTES + ALPHA_BYTE] !== 0) return true;
    return false;
}

export function tileKindsOfPicture(picture: SpriteImage, tileWidthPx: number, tileHeightPx: number): TileKind[] {
    const columns = Math.floor(picture.sizeX / tileWidthPx), rows = Math.floor(picture.sizeY / tileHeightPx), letters = freeLetters(), kinds: TileKind[] = [];
    for (let cell = 0; cell < columns * rows; cell++) {
        if (!hasPixels(picture, cell % columns * tileWidthPx, Math.floor(cell / columns) * tileHeightPx, tileWidthPx, tileHeightPx)) continue;
        const letter = letters.next().value as string | undefined;
        if (letter === undefined) break;
        kinds.push(Object.assign(new TileKind(), {letter, name: `${NAME_START}${kinds.length + FIRST_NUMBER}`, cell}));
    }
    return kinds;
}

import {SCREEN_UNIT_HEIGHT_PER_WIDTH, WHITE_RGB} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";

const LOGO_BLOCK = "█";
const PIXEL_ROWS_PER_LINE = SCREEN_UNIT_HEIGHT_PER_WIDTH;
const BLOCK_PALETTE: Readonly<Record<string, number>> = {[LOGO_BLOCK]: WHITE_RGB};

function logoImageOf(lines: readonly string[]): SpriteImage {
    const rows = lines.flatMap(line => Array.from({length: PIXEL_ROWS_PER_LINE}, () => line));
    return SpriteImage.fromPattern(rows, BLOCK_PALETTE);
}

export class TitleLogoImage {
    private _lines: readonly string[] | undefined;
    private _image: SpriteImage | undefined;

    public of(lines: readonly string[]): SpriteImage {
        if (this._image === undefined || lines !== this._lines) {
            this._lines = lines;
            this._image = logoImageOf(lines);
        }
        return this._image;
    }
}

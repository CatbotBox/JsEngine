import {Resource} from "../core/resource";
import type {SpriteImage} from "../rendering/2d/spriteImage";

const DEFAULT_LETTER = "#";
const DEFAULT_TILE_PX = 16;
const FIRST_CELL = 0;
const ONE_FRAME = 1;
const DEFAULT_FRAME_MS = 100;
const NO_VALUE = 0;
const ONE_UNIT = 1;
const LOWEST_WALK_COST = 1;

export const CANNOT_BE_CLEARED = "";

export class TileNumber {
    public name = "";
    public value = NO_VALUE;
}

export class TileKind {
    public letter = DEFAULT_LETTER;
    public name = "";
    public cell = FIRST_CELL;
    public frames = ONE_FRAME;
    public frameMs = DEFAULT_FRAME_MS;
    public edges = false;
    public solid = false;
    public walkCost = LOWEST_WALK_COST;
    public clearsTo = CANNOT_BE_CLEARED;
    public numbers: TileNumber[] = [];

    public numberOf(name: string): number | undefined {
        return this.numbers.find(number => number.name === name)?.value;
    }
}

export class TileSet extends Resource {
    public image: SpriteImage | undefined;
    public tileWidthPx = DEFAULT_TILE_PX;
    public tileHeightPx = DEFAULT_TILE_PX;
    public tiles: TileKind[] = [];

    public get tileWidthUnits(): number {
        return this.image === undefined ? ONE_UNIT : this.tileWidthPx / this.image.pixelsPerUnit;
    }

    public get tileHeightUnits(): number {
        return this.image === undefined ? ONE_UNIT : this.tileHeightPx / this.image.pixelsPerUnit;
    }

    public kindWithLetter(letter: string): TileKind | undefined {
        return this.tiles.find(kind => kind.letter === letter);
    }

    public kindNamed(name: string): TileKind | undefined {
        return this.tiles.find(kind => kind.name === name);
    }
}

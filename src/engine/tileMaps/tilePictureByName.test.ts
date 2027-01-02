import {Color} from "../rendering/color";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {describe, expect, test} from "../testing/harness";
import {TileNeighbours, tilePicture} from "./tilePictureByName";
import {TileKind, TileSet} from "./tileSet";

const TILE_PX = 2;
const CELLS = 18;
const PIXELS_PER_UNIT = 4;
const RGBA_BYTES = 4;

function sheet(): SpriteImage {
    const width = CELLS * TILE_PX, rgba = new Uint8Array(width * TILE_PX * RGBA_BYTES);
    for (let pixel = 0; pixel < width * TILE_PX; pixel++) rgba.set([Math.floor(pixel % width / TILE_PX), 0, 0, 255], pixel * RGBA_BYTES);
    return SpriteImage.fromPixels(width, TILE_PX, rgba, PIXELS_PER_UNIT);
}

function tileSet(image: SpriteImage | undefined): TileSet {
    const rock = Object.assign(new TileKind(), {letter: "#", name: "rock", cell: 1, edges: true}), floor = Object.assign(new TileKind(), {letter: "_", name: "floor", cell: 17});
    return Object.assign(new TileSet(), {image, tileWidthPx: TILE_PX, tileHeightPx: TILE_PX, tiles: [rock, floor]});
}

function cellOf(picture: SpriteImage | undefined): number | undefined {
    return picture?.rgba[0];
}

describe("the picture of a tile by its name", () => {
    test("is the tile's part of the sheet, in the size it has on a map", () => {
        const floor = tilePicture(tileSet(sheet()), "floor")!;
        expect([cellOf(floor), floor.sizeX, floor.sizeY, floor.widthUnits]).toEqual([17, TILE_PX, TILE_PX, TILE_PX / PIXELS_PER_UNIT]);
    });

    test("of a tile with edges is the one in the middle of its kind, or the one that stands alone", () => {
        const tiles = tileSet(sheet());
        expect([cellOf(tilePicture(tiles, "rock")), cellOf(tilePicture(tiles, "rock", TileNeighbours.NoneTheSame))]).toEqual([16, 1]);
    });

    test("is made once, and anew for another sheet", () => {
        const tiles = tileSet(sheet()), first = tilePicture(tiles, "floor");
        expect(tilePicture(tiles, "floor")).toBe(first);
        tiles.image = SpriteImage.solid(CELLS * TILE_PX, TILE_PX, Color.hex("#070000"));
        expect(cellOf(tilePicture(tiles, "floor"))).toBe(7);
    });

    test("is none on a server without pictures, and a wrong name says which there are", () => {
        expect(tilePicture(tileSet(undefined), "floor")).toBe(undefined);
        expect(() => tilePicture(tileSet(sheet()), "lava")).toThrow('no tile "lava"; it has "rock", "floor"');
    });
});

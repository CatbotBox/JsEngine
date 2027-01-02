import {describe, expect, test} from "@jsengine/engine/testing";
import {Color} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {tileArea, TileKind, TileMap, TileSet} from "@jsengine/engine/tileMaps";
import {GroundLook, LandLook, ThingLook, TileLook} from "../../generated/resources";
import {LandPainter, OVERLAP_PX, PAINTED_TILES} from "./landPainter";
import {LandPlan} from "./landPlan";

const TILE_PX = 32;
const PICTURE_PX = 16;
const SIDE_PX = PAINTED_TILES * TILE_PX;
const GRASS = Color.hex("#00ff00");
const ROCK = Color.hex("#808080");
const LEAF = Color.hex("#ff0000");
const RAISED = 1;
const ROUGH = 0.5;
const GREEN_BYTE = 1;
const RGBA_BYTES = 4;

function groundNamed(name: string, color: Color, rise: number): GroundLook {
    return Object.assign(new GroundLook(), {name, picture: SpriteImage.solid(PICTURE_PX, PICTURE_PX, color), rise, slabPx: 1, roughness: ROUGH});
}

function tileOf(tile: string, ground: string, things: string[] = []): TileLook {
    return Object.assign(new TileLook(), {tile, ground, things});
}

function lookOf(): LandLook {
    const tree = Object.assign(new ThingLook(), {name: "tree", high: SpriteImage.solid(PICTURE_PX, PICTURE_PX, LEAF)});
    return Object.assign(new LandLook(), {beyond: "rock", grounds: [groundNamed("grass", GRASS, 0), groundNamed("rock", ROCK, RAISED)], things: [tree], tiles: [tileOf("grass", "grass"), tileOf("rock", "rock"), tileOf("tree", "grass", ["tree"])]});
}

function painterOf(rows: readonly string[]): LandPainter {
    const map = new TileMap(), tileSet = new TileSet();
    tileSet.tiles = [["g", "grass"], ["r", "rock"], ["t", "tree"]].map(([letter, name]) => Object.assign(new TileKind(), {letter, name}));
    map.tileSet = tileSet;
    map.areas = [tileArea([...rows])];
    return new LandPainter(new LandPlan(lookOf(), map, TILE_PX), TILE_PX);
}

describe("LandPainter", () => {
    test("neighbouring pieces show the same where they overlap, so no seam is visible", () => {
        const painter = painterOf(Array.from({length: PAINTED_TILES}, (_, row) => "gggrrggg".repeat(2).slice(row % 3) + "ggg".slice(0, row % 3)));
        const left = painter.paint(0, 0).picture, right = painter.paint(1, 0).picture;
        const columnOf = (pixels: Uint32Array, x: number): number[] => Array.from({length: SIDE_PX}, (_, y) => pixels[y * left.widthPx + x]);
        for (let x = 0; x < OVERLAP_PX; x++) expect(columnOf(left.pixels, SIDE_PX + x)).toEqual(columnOf(right.pixels, x));
    });

    test("a border between two grounds isn't straight", () => {
        const {picture} = painterOf(Array.from({length: PAINTED_TILES}, () => "ggggrrrr")).paint(0, 0);
        const borders = new Set(Array.from({length: SIDE_PX}, (_, y) => {
            let x = 0;
            while (picture.rgba[(y * picture.widthPx + x) * RGBA_BYTES + GREEN_BYTE] > picture.rgba[(y * picture.widthPx + x) * RGBA_BYTES]) x++;
            return x;
        }));
        expect(borders.size > 2).toBe(true);
    });

    test("a tree belongs to the one piece its tile lies in", () => {
        const painter = painterOf(["ggggggggtggggggg"]);
        expect(painter.paint(0, 0).standingThings.length).toBe(0);
        expect(painter.paint(1, 0).standingThings.map(({thing}) => thing.look.name)).toEqual(["tree"]);
    });

    test("names what its look is missing", () => {
        const look = lookOf();
        look.tiles.push(tileOf("bog", "mud"));
        expect(() => new LandPlan(look, new TileMap(), TILE_PX)).toThrow('no ground has the name "mud"');
    });
});

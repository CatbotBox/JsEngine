import {writeFileSync} from "fs";
import {join} from "path";
import {Color} from "../../src/engine/rendering";
import {CANNOT_BE_CLEARED} from "../../src/engine/tileMaps";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import type {Picture} from "../shopkeeper/art/canvas";
import {encodePalettePng} from "../shopkeeper/art/palettePng";
import {writePicture, writeSheet} from "../shopkeeper/art/sheets";
import {DIGGER_SUITS, diggerClips} from "./art/diggers";
import {blownLeaf, FIXTURES, MOVING_PICTURES, seedFluff, smokePuff, splitRowOf} from "./art/fixtures";
import type {Fixture} from "./art/fixtures";
import {facePictures, GROUND_PICTURES} from "./art/grounds";
import {LAND_LOOK_SCHEMA, LAND_LOOK_TYPES, LAND_TILES, landLookFields} from "./art/landLook";
import {landTileSheet} from "./art/landTiles";
import {PIXELS_PER_UNIT, TILE_PX} from "./art/palette";
import {Paper} from "./art/paper";
import {thingPictures} from "./art/plants";

const PROJECT = join(REPO_ROOT, "demo", "underworks");
const SPRITES_FOLDER = join(PROJECT, "sprites");
const FIRST_DIGGER = 1;
const JSON_INDENT_SPACES = 2;
const ASSET_HEAD = {format: "jsengine-asset", version: 1} as const;
const SCATTER_SEED = 5;
const ONE_FRAME = 1;
const DEFAULT_FRAME_MS = 100;
const PLAIN_WALK_COST = 1;
const AIR_SIDE_PX = 16;
const AIR_PIXELS_PER_UNIT = 0.0625;

function writeSmall(name: string, picture: Picture): void {
    writePicture(SPRITES_FOLDER, name, picture, PIXELS_PER_UNIT);
    try {
        writeFileSync(join(SPRITES_FOLDER, `${name}.png`), encodePalettePng(picture));
    } catch (error) {
        if (!(error instanceof Error && error.message.startsWith("A palette picture"))) throw error;
    }
}

function writeAsset(name: string, asset: object): void {
    writeFileSync(join(PROJECT, "assets", `${name}.asset.json`), JSON.stringify({...ASSET_HEAD, ...asset}, null, JSON_INDENT_SPACES) + "\n");
}

function writeFixture(name: string, fixture: Fixture): void {
    const {picture} = fixture, split = splitRowOf(fixture), paper = new Paper(picture.widthPx, picture.heightPx).paste(picture, 0, 0);
    if (split < picture.heightPx) writeSmall(name, paper.part(0, split, picture.widthPx, picture.heightPx - split));
    if (split > 0) writeSmall(`${name}Top`, paper.part(0, 0, picture.widthPx, split));
}

const things = thingPictures();
for (const [name, draw] of Object.entries(GROUND_PICTURES)) writeSmall(name, draw());
for (const [name, picture] of facePictures()) writeSmall(name, picture);
for (const {name, low, high} of things) {
    if (low !== undefined) writeSmall(`${name}Low`, low);
    if (high !== undefined) writeSmall(`${name}High`, high);
}
for (const [name, draw] of Object.entries(FIXTURES)) writeFixture(name, draw());
for (const [name, {frameMs, pictures}] of Object.entries(MOVING_PICTURES)) writeSheet(SPRITES_FOLDER, name, [{name: "turn", frameMs, loop: "Loop", pictures: pictures()}], PIXELS_PER_UNIT);
writeSmall("smokePuff", smokePuff());
writeSmall("blownLeaf", blownLeaf());
writeSmall("seedFluff", seedFluff());
writePicture(SPRITES_FOLDER, "air", new Paper(AIR_SIDE_PX, AIR_SIDE_PX).rect(0, 0, AIR_SIDE_PX, AIR_SIDE_PX, Color.WHITE), AIR_PIXELS_PER_UNIT);
writeSmall("landTiles", landTileSheet());
DIGGER_SUITS.forEach((suit, index) => writeSheet(SPRITES_FOLDER, `digger${index + FIRST_DIGGER}`, diggerClips(suit), PIXELS_PER_UNIT));
writeAsset("landTiles", {
    type: "TileSet",
    fields: {
        image: {path: "sprites/landTiles.png"}, tileWidthPx: TILE_PX, tileHeightPx: TILE_PX,
        tiles: LAND_TILES.map(({tile, letter, solid = false, clearsTo = CANNOT_BE_CLEARED}, index) => ({letter, name: tile, cell: index, frames: ONE_FRAME, frameMs: DEFAULT_FRAME_MS, edges: false, solid, walkCost: PLAIN_WALK_COST, numbers: [], clearsTo})),
    },
});
writeAsset("landLook", {type: "LandLook", types: LAND_LOOK_TYPES, schema: LAND_LOOK_SCHEMA, fields: landLookFields(things, SCATTER_SEED)});

import {Color} from "../../../src/engine/rendering";
import {RGBA_BYTES} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {OPAQUE} from "../../shopkeeper/art/ink";
import {groundPictureOf, LAND_TILES} from "./landLook";
import {GROUND_PICTURES} from "./grounds";
import {TILE_PX} from "./palette";
import {Paper, rgbOf} from "./paper";
import {thingPictures} from "./plants";

const SHEET_COLUMNS = 8;
const SOLID_EDGE = rgbOf("#20141a");
const SOLID_EDGE_ALPHA = 120;

export function landTileSheet(): Picture {
    const sheet = new Paper(SHEET_COLUMNS * TILE_PX, Math.ceil(LAND_TILES.length / SHEET_COLUMNS) * TILE_PX), things = new Map(thingPictures().map(thing => [thing.name, thing]));
    LAND_TILES.forEach(({ground, things: shown = [], solid = false}, index) => {
        const tile = new Paper(TILE_PX, TILE_PX).paste(GROUND_PICTURES[groundPictureOf(ground)](), 0, 0), thing = things.get(shown[0] ?? ""), picture = thing?.high ?? thing?.low;
        if (picture !== undefined) tile.each((x, y) => {
            const scale = Math.max(picture.widthPx, picture.heightPx) / TILE_PX, from = (Math.floor(y * scale) * picture.widthPx + Math.floor(x * scale)) * RGBA_BYTES;
            return x * scale < picture.widthPx && y * scale < picture.heightPx && picture.rgba[from + RGBA_BYTES - 1] === OPAQUE ? Color.rgb(picture.rgba[from], picture.rgba[from + 1], picture.rgba[from + 2]) : undefined;
        });
        if (solid) tile.rect(0, 0, TILE_PX, 1, SOLID_EDGE, SOLID_EDGE_ALPHA).rect(0, 0, 1, TILE_PX, SOLID_EDGE, SOLID_EDGE_ALPHA);
        sheet.paste(tile, index % SHEET_COLUMNS * TILE_PX, Math.floor(index / SHEET_COLUMNS) * TILE_PX);
    });
    return sheet;
}

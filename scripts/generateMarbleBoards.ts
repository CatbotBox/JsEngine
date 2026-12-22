import type * as FileSystem from "fs";
import {BOARD_LOOKS, SHARED_FLOORS} from "./marble/boards/boardLooks";
import type {BoardLook, Shine} from "./marble/boards/boardLooks";
import {slabEdge} from "./marble/boards/stoneWallPainters";
import {paintedJpeg} from "./marble/boards/surfaceImage";
import type {Rgb, SurfacePainter} from "./marble/boards/surfaceImage";
import {chosenStyle} from "./marble/drawings/chosenStyle";
import {FLOOR_TILES, floorTilesPng} from "./marble/drawings/floorTiles";

const BOARD_DIRECTORY = "demo/marble/models/board";
const WALL_LENGTH_PIXELS = 512;
const WALL_HEIGHT_PIXELS = 64;
const SLAB_LENGTH_PIXELS = 256;
const SLAB_HEIGHT_PIXELS = 32;
const WALL_QUALITY = 86;
const DULL: Shine = {specular: 0, shininess: 1};
const RIM_SHINE: Shine = {specular: 0.4, shininess: 40};
const RIM_GLOW = 0.16;
const WHITE: Rgb = [1, 1, 1];
const SLAB_EDGE = "slabEdge";
const LOOK_MATERIALS = ["Floor", "WallTop", "WallSide", "Rim", "FloorSide"];
const SWATCH_TRIANGLE = ["v 0 0 0", "v 0 0 1", "v 1 0 0", "vt 0 0", "vn 0 1 0"];
const SWATCH_FACE = "f 1/1/1 2/1/1 3/1/1";

const fs = require("fs") as typeof FileSystem;
const style = chosenStyle();

function writeImage(name: string, width: number, height: number, painter: SurfacePainter): string {
    const file = `${name}.jpg`;
    fs.writeFileSync(`${BOARD_DIRECTORY}/${file}`, paintedJpeg(width, height, painter, WALL_QUALITY));
    return file;
}

function writeFloor(tiles: keyof typeof FLOOR_TILES, name: string): string {
    const file = `${name}.png`;
    fs.writeFileSync(`${BOARD_DIRECTORY}/${file}`, floorTilesPng(FLOOR_TILES[tiles], style));
    return file;
}

function materialText(name: string, color: readonly number[], {specular, shininess}: Shine, imageOrNone?: string): string {
    const lines = [`newmtl ${name}`, `Kd ${color.join(" ")}`];
    if (specular > 0) lines.push(`Ks ${specular} ${specular} ${specular}`, `Ns ${shininess}`);
    if (imageOrNone !== undefined) lines.push(`map_Kd ${imageOrNone}`);
    return lines.join("\n") + "\n";
}

function swatchObj(name: string, materials: readonly string[]): string {
    const faces = materials.flatMap(material => [`usemtl ${material}`, SWATCH_FACE]);
    return [`mtllib ${name}.mtl`, "o Swatches", ...SWATCH_TRIANGLE, ...faces].join("\n") + "\n";
}

function writeLook(look: BoardLook, shared: readonly string[]): void {
    const floor = writeFloor(look.name, `${look.name}Floor`);
    const top = writeImage(`${look.name}WallTop`, WALL_LENGTH_PIXELS, WALL_HEIGHT_PIXELS, look.wallTop);
    const side = writeImage(`${look.name}WallSide`, WALL_LENGTH_PIXELS, WALL_HEIGHT_PIXELS, look.wallSide);
    const materials = [
        materialText("Floor", WHITE, look.floorShine, floor),
        materialText("WallTop", WHITE, look.wallShine, top),
        materialText("WallSide", WHITE, look.wallShine, side),
        `${materialText("Rim", WHITE, RIM_SHINE)}Ke ${RIM_GLOW} ${RIM_GLOW} ${RIM_GLOW}\n`,
        materialText("FloorSide", look.slabShade, DULL, `${SLAB_EDGE}.jpg`),
        ...shared,
    ];
    fs.writeFileSync(`${BOARD_DIRECTORY}/${look.name}.mtl`, materials.join(""));
    const swatches = [...LOOK_MATERIALS, ...SHARED_FLOORS.map(({material}) => material)];
    fs.writeFileSync(`${BOARD_DIRECTORY}/${look.name}.obj`, swatchObj(look.name, swatches));
}

fs.mkdirSync(BOARD_DIRECTORY, {recursive: true});
writeImage(SLAB_EDGE, SLAB_LENGTH_PIXELS, SLAB_HEIGHT_PIXELS, slabEdge);
const shared = SHARED_FLOORS.map(({name, material, shine}) => {
    return materialText(material, WHITE, shine, writeFloor(name, name));
});
for (const look of BOARD_LOOKS) writeLook(look, shared);
console.log(`wrote the floor and wall materials of ${BOARD_LOOKS.length} worlds to ${BOARD_DIRECTORY}`);

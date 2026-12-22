import type * as FileSystem from "fs";
import {BOARD_LOOKS, SHARED_FLOORS} from "./marble/boards/boardLooks";
import type {BoardLook, Shine} from "./marble/boards/boardLooks";
import {EVEN_RELIEF, paintedJpeg, SUNLIT_RELIEF} from "./marble/boards/surfaceImage";
import type {Relief, SurfacePainter} from "./marble/boards/surfaceImage";
import {slabEdge} from "./marble/boards/wallPainters";

const BOARD_DIRECTORY = "demo/marble/models/board";
const FLOOR_PIXELS = 256;
const WALL_LENGTH_PIXELS = 512;
const WALL_HEIGHT_PIXELS = 64;
const SLAB_LENGTH_PIXELS = 256;
const SLAB_HEIGHT_PIXELS = 32;
const FLOOR_QUALITY = 84;
const WALL_QUALITY = 86;
const DULL: Shine = {specular: 0, shininess: 1};
const RIM_SHINE: Shine = {specular: 0.4, shininess: 40};
const RIM_GLOW = 0.16;

const fs = require("fs") as typeof FileSystem;

function writeImage(name: string, width: number, height: number, painter: SurfacePainter, relief: Relief, quality: number): string {
    const file = `${name}.jpg`;
    fs.writeFileSync(`${BOARD_DIRECTORY}/${file}`, paintedJpeg(width, height, painter, relief, quality));
    return file;
}

function materialText(name: string, color: readonly number[], {specular, shininess}: Shine, imageOrNone?: string): string {
    const lines = [`newmtl ${name}`, `Kd ${color.join(" ")}`];
    if (specular > 0) lines.push(`Ks ${specular} ${specular} ${specular}`, `Ns ${shininess}`);
    if (imageOrNone !== undefined) lines.push(`map_Kd ${imageOrNone}`);
    return lines.join("\n") + "\n";
}

function swatchObj(name: string, materials: readonly string[]): string {
    return [`mtllib ${name}.mtl`, "o Swatches", "v 0 0 0", "v 0 0 1", "v 1 0 0", "vt 0 0", "vn 0 1 0", ...materials.flatMap(material => [`usemtl ${material}`, "f 1/1/1 2/1/1 3/1/1"])].join("\n") + "\n";
}

function writeLook(look: BoardLook, shared: readonly string[]): void {
    const white = [1, 1, 1], floor = writeImage(`${look.name}Floor`, FLOOR_PIXELS, FLOOR_PIXELS, look.floor, SUNLIT_RELIEF, FLOOR_QUALITY);
    const top = writeImage(`${look.name}WallTop`, WALL_LENGTH_PIXELS, WALL_HEIGHT_PIXELS, look.wallTop, EVEN_RELIEF, WALL_QUALITY);
    const side = writeImage(`${look.name}WallSide`, WALL_LENGTH_PIXELS, WALL_HEIGHT_PIXELS, look.wallSide, EVEN_RELIEF, WALL_QUALITY);
    const materials = [
        materialText("Floor", white, look.floorShine, floor),
        materialText("WallTop", white, look.wallShine, top),
        materialText("WallSide", white, look.wallShine, side),
        `${materialText("Rim", white, RIM_SHINE)}Ke ${RIM_GLOW} ${RIM_GLOW} ${RIM_GLOW}\n`,
        materialText("FloorSide", look.slabShade, DULL, "slabEdge.jpg"),
        ...shared,
    ];
    fs.writeFileSync(`${BOARD_DIRECTORY}/${look.name}.mtl`, materials.join(""));
    fs.writeFileSync(`${BOARD_DIRECTORY}/${look.name}.obj`, swatchObj(look.name, ["Floor", "WallTop", "WallSide", "Rim", "FloorSide", ...SHARED_FLOORS.map(({material}) => material)]));
}

fs.mkdirSync(BOARD_DIRECTORY, {recursive: true});
writeImage("slabEdge", SLAB_LENGTH_PIXELS, SLAB_HEIGHT_PIXELS, slabEdge, EVEN_RELIEF, WALL_QUALITY);
const shared = SHARED_FLOORS.map(({name, material, painter, shine}) => materialText(material, [1, 1, 1], shine, writeImage(name, FLOOR_PIXELS, FLOOR_PIXELS, painter, SUNLIT_RELIEF, FLOOR_QUALITY)));
for (const look of BOARD_LOOKS) writeLook(look, shared);
console.log(`wrote the floor and wall materials of ${BOARD_LOOKS.length} worlds to ${BOARD_DIRECTORY}`);

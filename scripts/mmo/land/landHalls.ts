import type {FixtureName} from "../art/fixtures";
import type {LandBuilder} from "./landBuilder";
import {grown} from "./landGrid";
import type {TileRectangle} from "./landGrid";
import {clearing, pitchCamp} from "./landShapes";

const DOOR_TILES = 6;
const WALL_ROWS = 2;
const ROOF_TILES = 4;
const ROOF_RISE_TILES = 2;
const YARD_TILES = 3;
const MACHINE_ROWS = 5;
const ROAD_COLUMN = 330;
const HALF = 0.5;
const ROOFS: readonly FixtureName[] = ["hallRoofA", "hallRoofB", "hallRoofC"];

interface Hall extends TileRectangle {
    readonly machines: readonly FixtureName[];
}

const HALLS: readonly Hall[] = [
    {left: 296, top: 172, columns: 24, rows: 16, machines: ["brokenEngine", "spool", "crates", "brokenEngine"]},
    {left: 344, top: 168, columns: 28, rows: 16, machines: ["piston", "furnace", "barrels", "piston"]},
    {left: 298, top: 226, columns: 24, rows: 16, machines: ["spool", "crates", "crates", "barrels", "spool"]},
    {left: 346, top: 224, columns: 28, rows: 20, machines: ["furnace", "brokenEngine", "tankRed", "piston", "crates"]},
    {left: 300, top: 118, columns: 24, rows: 16, machines: ["tankTeal", "tankRed", "barrels"]},
    {left: 346, top: 112, columns: 28, rows: 16, machines: ["piston", "brokenEngine", "crates", "spool"]},
];

function raiseHall(land: LandBuilder, hall: Hall): void {
    const {grid} = land, {left, top, columns, rows, machines} = hall, doorLeft = left + Math.floor((columns - DOOR_TILES) * HALF);
    grid.each(grown(hall, YARD_TILES), (x, y) => {
        if (!land.isRoad(x, y)) grid.put(x, y, "plates");
    });
    grid.fill(hall, "brickWall");
    grid.fill({left: left + 1, top: top + WALL_ROWS, columns: columns - 2, rows: rows - 2 * WALL_ROWS}, "worksFloor");
    for (const row of [top, top + rows - WALL_ROWS]) grid.fill({left: doorLeft, top: row, columns: DOOR_TILES, rows: WALL_ROWS}, "worksFloor");
    grid.fill({left: left + (left < ROAD_COLUMN ? columns - 1 : 0), top: top + 6, columns: 1, rows: 5}, "worksFloor");
    machines.forEach((machine, index) => {
        const size = land.sizeOf(machine), across = index % 2 === 0 ? left + 2 : left + columns - 2 - size.columns, down = top + WALL_ROWS + 1 + Math.floor(index / 2) * MACHINE_ROWS;
        if (down + size.rows < top + rows - WALL_ROWS - 1) land.place(machine, across, down);
    });
    const roofRows = Math.ceil((rows - WALL_ROWS) / ROOF_TILES);
    for (let column = 0; column * ROOF_TILES < columns; column++) {
        for (let row = 0; row < roofRows; row++) land.hang(ROOFS[(row * 2 + column * 5 + left) % ROOFS.length], left + column * ROOF_TILES, top - ROOF_RISE_TILES + row * ROOF_TILES, hall);
        land.hang("roofEdge", left + column * ROOF_TILES, top - ROOF_RISE_TILES + roofRows * ROOF_TILES, hall);
    }
    land.hang("doorway", doorLeft, top + rows - WALL_ROWS, hall);
    land.keep(grown(hall, YARD_TILES));
}

export function buildHalls(land: LandBuilder): void {
    for (const hall of HALLS) land.around(hall.left + hall.columns / 2, hall.top + hall.rows / 2, () => raiseHall(land, hall));
    for (const [name, x, y] of [["chimneyRed", 323, 178], ["chimneyRed", 339, 216], ["chimneyPale", 375, 176], ["chimneyRed", 326, 124], ["cooler", 356, 142], ["cooler", 367, 140], ["crane", 300, 196]] as const) land.around(x, y, () => land.place(name, x, y));
    for (const top of [150, 190, 246]) land.around(334, top, () => {
        land.hang("gantry", 327, top - 3);
        land.hang("gantry", 335, top - 3);
        land.place("gantryLeg", 327, top);
        land.place("gantryLeg", 341, top);
    });
    for (const [name, x, y] of [["tankRed", 378, 200], ["tankTeal", 372, 203], ["spool", 318, 209], ["crates", 310, 211], ["barrels", 290, 212], ["brokenEngine", 352, 208], ["crates", 362, 209], ["brokenEngine", 302, 258], ["spool", 314, 254], ["boiler", 352, 258], ["tankRed", 362, 260]] as const) land.around(x, y, () => void land.tryPlace(name, x, y, 0));
    land.around(318, 52, () => {
        clearing(land, 318, 52, 11, 8);
        pitchCamp(land, 312, 48, ["tentRed", "tentCream"]);
        land.area({name: "Yard camp", kind: "Camp", danger: 2, work: ["trade", "scrap"], left: 308, top: 45, columns: 20, rows: 14});
    });
}

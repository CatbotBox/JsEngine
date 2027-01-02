import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import type {LandBuilder} from "./landBuilder";
import {clearing, pitchCamp} from "./landShapes";

const CHASM_SEED = 27;
const ACROSS_SEED = 22;
const DOWN_SEED = 21;
const HALF = 0.5;
const ACROSS = {row: 97, reachTiles: 5, patchTiles: 16} as const;
const DOWN_COLUMNS = [160, 240] as const;
const DOWN = {fromRow: 9, reachTiles: 4.5, patchTiles: 14} as const;
const SWAY_TILES = 14;
const RAIL_TILES = 4;
const BRIDGE_TILES = 6;
const TURBINES: readonly (readonly [x: number, y: number])[] = [[112, 44], [136, 38], [178, 42], [214, 36], [226, 72], [178, 76], [264, 38], [288, 50], [110, 76]];

function bridgeDown(land: LandBuilder, left: number, top: number, rows: number): void {
    land.around(left, ACROSS.row, () => {
        land.grid.fill({left, top, columns: BRIDGE_TILES, rows}, "bridge");
        land.keep({left: left - 2, top: top - 3, columns: BRIDGE_TILES + 4, rows: rows + 6});
        for (let y = top; y + RAIL_TILES <= top + rows; y += RAIL_TILES) for (const x of [left - 1, left + BRIDGE_TILES - 1]) land.hang("railDown", x, y);
    });
}

function bridgeAcross(land: LandBuilder, left: number, top: number, columns: number): void {
    land.around(left + columns / 2, top, () => {
        land.grid.fill({left, top, columns, rows: BRIDGE_TILES}, "bridge");
        land.keep({left: left - 3, top: top - 2, columns: columns + 6, rows: BRIDGE_TILES + 4});
        for (let x = left; x + RAIL_TILES <= left + columns; x += RAIL_TILES) {
            land.hang("railAcross", x, top);
            land.hang("railAcrossNear", x, top + BRIDGE_TILES);
        }
    });
}

export function cutChasms(land: LandBuilder): void {
    const {grid, biomes, tilesAcross} = land, {scale} = biomes, across = Math.round(ACROSS.row * scale);
    const reachAt = (x: number, y: number, reachTiles: number): number => reachTiles + (landNoise(x / 8, y / 8, CHASM_SEED) - HALF) * 5;
    for (let x = 0; x < tilesAcross; x++) {
        const y = Math.round(across + (landNoise(x / ACROSS.patchTiles, 3, ACROSS_SEED) - HALF) * SWAY_TILES), reach = reachAt(x, y, ACROSS.reachTiles);
        if (biomes.at(x, y - 14) === "Heights") for (let down = -Math.round(reach); down <= reach; down++) grid.put(x, y + down, "mist");
    }
    for (const column of DOWN_COLUMNS) for (let y = DOWN.fromRow; y < across; y++) {
        const x = Math.round(column * scale + (landNoise(y / DOWN.patchTiles, column, DOWN_SEED) - HALF) * SWAY_TILES), reach = reachAt(x, y, DOWN.reachTiles);
        for (let right = -Math.round(reach); right <= reach; right++) grid.put(x + right, y, "mist");
    }
    for (const left of [126, 197, 268]) bridgeDown(land, left, 86, 24);
    for (const [left, top] of [[146, 59], [226, 59], [148, 30]] as const) bridgeAcross(land, left, top, 28);
}

export function raiseHeights(land: LandBuilder): void {
    for (const [x, y] of TURBINES) land.around(x, y, () => {
        clearing(land, x + 2, y + 1, 7, 5);
        land.place("turbineTower", x, y);
    });
    land.around(212, 74, () => {
        clearing(land, 212, 74, 12, 9);
        pitchCamp(land, 206, 74, ["tentTeal", "tentCream"]);
        land.place("hutCream", 206, 68);
        land.place("barrels", 212, 69);
        land.area({name: "Cloud camp", kind: "Camp", danger: 1, work: ["trade", "stone"], left: 201, top: 66, columns: 24, rows: 20});
    });
    land.around(198, 42, () => land.area({name: "Turbine ridge", kind: "Resource", danger: 2, work: ["repair"], left: 170, top: 30, columns: 60, rows: 24}));
}

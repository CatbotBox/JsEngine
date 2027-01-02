import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import type {FixtureName} from "../art/fixtures";
import type {LandBuilder} from "./landBuilder";

const SHORE_SEED = 24;
const REED_SEED = 26;
const SHORE_TILES = 3;
const TENT_SPACING_TILES = 7;

export function clearing(land: LandBuilder, x: number, y: number, radiusX: number, radiusY: number): void {
    land.grid.eachInEllipse({x, y}, radiusX, radiusY, (tileX, tileY) => land.grid.clear(tileX, tileY));
    land.keep({left: x - radiusX, top: y - radiusY, columns: 2 * radiusX, rows: 2 * radiusY});
}

export function pond(land: LandBuilder, x: number, y: number, radiusX: number, radiusY: number): void {
    const {grid} = land;
    grid.eachInEllipse({x, y}, radiusX + SHORE_TILES, radiusY + SHORE_TILES, (tileX, tileY) => {
        if (landNoise(tileX / 4, tileY / 4, REED_SEED) > 0.55 && grid.tileAt(tileX, tileY) !== "water") grid.put(tileX, tileY, "reedbank");
    });
    grid.eachInEllipse({x, y}, radiusX, radiusY, (tileX, tileY) => {
        if (((tileX - x) / radiusX) ** 2 + ((tileY - y) / radiusY) ** 2 < 0.72 + landNoise(tileX / 5, tileY / 5, SHORE_SEED) * 0.4) grid.put(tileX, tileY, "water");
    });
    land.keep({left: x - radiusX - SHORE_TILES, top: y - radiusY - SHORE_TILES, columns: 2 * (radiusX + SHORE_TILES), rows: 2 * (radiusY + SHORE_TILES)});
}

export function pitchCamp(land: LandBuilder, x: number, y: number, tents: readonly FixtureName[]): void {
    tents.forEach((tent, index) => land.place(tent, x + index * TENT_SPACING_TILES, y));
    land.place("campfire", x + 5, y + 6);
    land.place("crates", x - 1, y + 7);
    land.keep({left: x - 2, top: y - 2, columns: tents.length * TENT_SPACING_TILES + 2, rows: 13});
}

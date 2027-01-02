import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import type {LandBuilder} from "./landBuilder";

const ASH_SEED = 91;
const ASH_PATCH_TILES = 6;
const ASH_FROM = 0.36;
const BORDER_FROM = 0.52;
const POSTS_FROM = 0.72;
const WILD_TO = 0.84;
const OUTLINE_SEED = 92;
const BROAD_TILES = 10;
const BROAD_SWAY = 1.1;
const RAGGED_TILES = 3.5;
const RAGGED_SWAY = 0.35;
const HALF = 0.5;
const POST_TILES = 7;
const POST_ROOM_TILES = 1;
const MOST_DANGER = 3;
const ASH_ON = ["meadow", "forestFloor", "cinder", "heath", "underFloor", "track", "plates", "underPlates"];

interface Wild {
    readonly name: string;
    readonly x: number;
    readonly y: number;
    readonly radiusX: number;
    readonly radiusY: number;
}

const WILDS: readonly Wild[] = [
    {name: "Red roots", x: 44, y: 48, radiusX: 30, radiusY: 32},
    {name: "Burnt hollow", x: 38, y: 358, radiusX: 27, radiusY: 27},
    {name: "Furnace field", x: 358, y: 44, radiusX: 30, radiusY: 29},
    {name: "Broken depths", x: 362, y: 369, radiusX: 25, radiusY: 19},
];

function outlineAt(x: number, y: number): number {
    return (landNoise(x / BROAD_TILES, y / BROAD_TILES, OUTLINE_SEED) - HALF) * BROAD_SWAY + (landNoise(x / RAGGED_TILES, y / RAGGED_TILES, OUTLINE_SEED) - HALF) * RAGGED_SWAY;
}

export function markWilds(land: LandBuilder): void {
    const {grid} = land;
    for (const {name, x, y, radiusX, radiusY} of WILDS) land.around(x, y, () => {
        const area = {left: x - radiusX, top: y - radiusY, columns: 2 * radiusX, rows: 2 * radiusY}, posts: (readonly [number, number])[] = [], borders: (readonly [number, number])[] = [];
        grid.each(area, (tileX, tileY) => {
            const edge = ((tileX - x) / radiusX) ** 2 + ((tileY - y) / radiusY) ** 2 + outlineAt(tileX, tileY);
            if (edge > WILD_TO) return;
            if (ASH_ON.includes(grid.tileAt(tileX, tileY)) && (edge > BORDER_FROM || landNoise(tileX / ASH_PATCH_TILES, tileY / ASH_PATCH_TILES, ASH_SEED) > ASH_FROM)) grid.put(tileX, tileY, "ash");
            if (edge > POSTS_FROM) borders.push([tileX, tileY]);
        });
        for (const [postX, postY] of borders) {
            if (posts.some(([otherX, otherY]) => Math.hypot(postX - otherX, postY - otherY) < POST_TILES) || !grid.hasRoomAround(postX, postY, POST_ROOM_TILES) || land.isRoad(postX, postY)) continue;
            grid.put(postX, postY, "warnPost");
            posts.push([postX, postY]);
        }
        land.area({name, kind: "Danger", danger: MOST_DANGER, work: ["fights", "creatures"], ...area});
    });
}

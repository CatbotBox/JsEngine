import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import type {FixtureName} from "../art/fixtures";
import type {LandBuilder} from "./landBuilder";

const ROUGH_SEED = 71;
const WALL_SEED = 72;
const SOFT_SEED = 73;
const SOFT_PATCH_TILES = 6;
const SOFT_FROM = 0.6;
const SOFT_REACH_TILES = 3;
const HALF = 0.5;
const TUNNEL_TILES = 7;
const WARP_TILES = 7;
const LAMP_TRIES = 9000;
const LAMP_ROOM_TILES = 3;
const LAMPS_APART_TILES = 13;
const MOST_LAMPS = 36;

interface Chamber {
    readonly x: number;
    readonly y: number;
    readonly radiusX: number;
    readonly radiusY: number;
    readonly isPlated: boolean;
    readonly machines: readonly (readonly [name: FixtureName, right: number, down: number])[];
}

const CHAMBERS: readonly Chamber[] = [
    {x: 200, y: 312, radiusX: 15, radiusY: 10, isPlated: true, machines: [["barrels", 7, -3]]},
    {x: 162, y: 332, radiusX: 15, radiusY: 12, isPlated: false, machines: [["boiler", -4, -7]]},
    {x: 207, y: 347, radiusX: 19, radiusY: 12, isPlated: true, machines: [["tentCream", -14, -6], ["tentTeal", 9, -6], ["campfire", -3, 2], ["piston", -2, -9]]},
    {x: 160, y: 366, radiusX: 17, radiusY: 13, isPlated: false, machines: []},
    {x: 214, y: 375, radiusX: 17, radiusY: 9, isPlated: false, machines: [["brokenEngine", -3, -5]]},
    {x: 252, y: 326, radiusX: 18, radiusY: 12, isPlated: true, machines: [["tankTeal", -13, -2], ["tankRed", 9, -3]]},
    {x: 260, y: 366, radiusX: 19, radiusY: 13, isPlated: false, machines: []},
    {x: 306, y: 320, radiusX: 15, radiusY: 10, isPlated: true, machines: [["crates", 7, -3]]},
    {x: 320, y: 356, radiusX: 21, radiusY: 13, isPlated: true, machines: [["furnace", -14, -8], ["piston", -4, -9], ["piston", 3, -9], ["furnace", 9, -8]]},
    {x: 360, y: 324, radiusX: 16, radiusY: 15, isPlated: false, machines: [["spool", 2, -8]]},
    {x: 362, y: 369, radiusX: 18, radiusY: 13, isPlated: false, machines: []},
];

const TUNNELS: readonly (readonly [from: number, to: number])[] = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 4], [0, 5], [2, 6], [4, 6], [5, 7], [5, 6], [6, 8], [7, 8], [7, 9], [8, 10], [9, 10]];

export function digUnderground(land: LandBuilder): void {
    const {grid} = land;
    for (const [from, to] of TUNNELS) {
        const [fromX, fromY] = land.scaled([CHAMBERS[from].x, CHAMBERS[from].y]), [toX, toY] = land.scaled([CHAMBERS[to].x, CHAMBERS[to].y]), steps = Math.ceil(Math.hypot(toX - fromX, toY - fromY));
        for (let step = 0; step <= steps; step++) {
            const share = step / steps, x = fromX + (toX - fromX) * share, sway = (landNoise(x / 9, from * 3 + to, ROUGH_SEED) - HALF) * 2 * WARP_TILES * Math.sin(share * Math.PI);
            grid.ellipse({x: x + sway * HALF, y: fromY + (toY - fromY) * share + sway}, TUNNEL_TILES * HALF, TUNNEL_TILES * HALF, "underFloor");
        }
    }
    for (const {x, y, radiusX, radiusY, isPlated, machines} of CHAMBERS) land.around(x, y, () => {
        grid.eachInEllipse({x, y}, radiusX, radiusY, (tileX, tileY) => {
            const edge = ((tileX - x) / radiusX) ** 2 + ((tileY - y) / radiusY) ** 2;
            if (edge >= 0.74 + landNoise(tileX / 5, tileY / 5, WALL_SEED) * HALF) return;
            grid.put(tileX, tileY, isPlated && edge < HALF && landNoise(tileX / 6, tileY / 6, ROUGH_SEED) < 0.72 ? "underPlates" : "underFloor");
        });
        for (const [name, right, down] of machines) land.place(name, x + right, y + down);
    });
    land.around(207, 347, () => land.area({name: "Lamp camp", kind: "Camp", danger: 1, work: ["trade", "ore"], left: 192, top: 338, columns: 30, rows: 18}));
    land.around(160, 366, () => land.area({name: "Glow grotto", kind: "Quiet", danger: 1, work: ["mushrooms"], left: 146, top: 354, columns: 28, rows: 24}));
    land.around(260, 366, () => land.area({name: "Gnawed tunnels", kind: "Danger", danger: 2, work: ["creatures"], left: 244, top: 354, columns: 34, rows: 24}));
    lightLamps(land);
}

function lightLamps({grid, random, biomes, tilesAcross}: LandBuilder): void {
    const lamps: (readonly [number, number])[] = [], most = MOST_LAMPS * biomes.scale ** 2;
    for (let attempt = 0; attempt < LAMP_TRIES * biomes.scale ** 2 && lamps.length < most; attempt++) {
        const x = random.indexBelow(tilesAcross), y = random.indexBelow(tilesAcross);
        if (!["underFloor", "underPlates"].includes(grid.tileAt(x, y)) || !grid.hasRoomAround(x, y, LAMP_ROOM_TILES) || grid.hasRoomAround(x, y, LAMP_ROOM_TILES + 1)) continue;
        if (lamps.some(([lampX, lampY]) => Math.hypot(x - lampX, y - lampY) < LAMPS_APART_TILES)) continue;
        grid.put(x, y, "underLamp");
        lamps.push([x, y]);
    }
}

export function softenRock({grid, biomes, tilesAcross}: LandBuilder): void {
    const soft: (readonly [number, number])[] = [], isNearOpen = (x: number, y: number): boolean => {
        for (let down = -SOFT_REACH_TILES; down <= SOFT_REACH_TILES; down++) for (let right = -SOFT_REACH_TILES; right <= SOFT_REACH_TILES; right++) if (grid.isOpen(x + right, y + down)) return true;
        return false;
    };
    for (let y = 0; y < tilesAcross; y++) for (let x = 0; x < tilesAcross; x++) {
        if (grid.tileAt(x, y) === "darkRock" && biomes.at(x, y) === "Underground" && landNoise(x / SOFT_PATCH_TILES, y / SOFT_PATCH_TILES, SOFT_SEED) > SOFT_FROM && isNearOpen(x, y)) soft.push([x, y]);
    }
    for (const [x, y] of soft) grid.put(x, y, "softRock");
}

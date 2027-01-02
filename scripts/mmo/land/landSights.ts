import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import type {FixtureName} from "../art/fixtures";
import type {LandBuilder} from "./landBuilder";
import {grown} from "./landGrid";
import {clearing, pond} from "./landShapes";

const WHEEL_SPOKES = 6;
const WORN_SEED = 27;
const HERB_SEED = 24;
const STREAM_SEED = 24;
const WORN_FROM = 0.74;
const HALF = 0.5;
const PIPE_TILES = 4;
const ARCH_TILES = 8;
const CROP_COLUMNS = 7;
const WHEELS: readonly (readonly [x: number, y: number, radius: number, teeth: number])[] = [[160, 140, 22, 18], [240, 150, 17, 14], [84, 262, 20, 16], [68, 66, 21, 16], [232, 268, 15, 12], [350, 76, 20, 16], [200, 62, 19, 16], [64, 322, 22, 18]];
const PLOTS: readonly (readonly [left: number, top: number, crops: readonly string[]])[] = [[164, 246, ["wheat", "wheat"]], [164, 257, ["cabbages", "pumpkins"]], [210, 252, ["cabbages", "wheat"]], [226, 250, ["pumpkins", "cabbages"]]];
const FREE_LOTS: readonly (readonly [name: string, left: number, top: number])[] = [["West lots", 142, 236], ["North lots", 226, 188], ["East lots", 240, 232], ["Gate lots", 148, 194]];
const LOT = {columns: 18, rows: 11} as const;

export function sinkWheels(land: LandBuilder): void {
    for (const [x, y, radius, teeth] of WHEELS) land.around(x, y, () => land.grid.eachInEllipse({x, y}, radius * 1.16, radius * 1.16, (tileX, tileY) => {
        const right = tileX - x, down = tileY - y, distance = Math.hypot(right, down) / radius, angle = Math.atan2(down, right), isTooth = Math.cos(angle * teeth) > 0.1;
        const isRim = distance > 0.74 && distance < (isTooth ? 1.15 : 0.96), isHub = distance < 0.26 && distance > 0.1, isSpoke = distance < 0.76 && distance > 0.2 && Math.abs(Math.sin(angle * WHEEL_SPOKES * HALF)) * distance < 0.13;
        if ((isRim || isHub || isSpoke) && landNoise(tileX / 6, tileY / 6, WORN_SEED) < WORN_FROM && land.grid.isOpen(tileX, tileY)) land.grid.put(tileX, tileY, "plates");
    }));
}

function plantFields(land: LandBuilder): void {
    const {grid} = land;
    for (const [left, top, crops] of PLOTS) {
        const plot = {left, top, columns: 2 * CROP_COLUMNS, rows: 8};
        grid.fill(plot, "soil");
        grid.each(plot, (x, y) => {
            if ((x - left) % CROP_COLUMNS !== CROP_COLUMNS - 1 && (y - top) % 2 === 1) grid.put(x, y, crops[Math.floor((x - left) / CROP_COLUMNS)]);
        });
        land.keep(grown(plot, 2));
    }
    land.place("scarecrow", 177, 255);
    land.place("scarecrow", 221, 249);
}

export function buildMeadow(land: LandBuilder): void {
    const {grid} = land;
    land.around(252, 180, () => {
        clearing(land, 252, 180, 15, 11);
        land.place("buriedCog", 246, 178);
        land.area({name: "Cog meadow", kind: "Danger", danger: 1, work: ["creatures"], left: 238, top: 170, columns: 30, rows: 22});
    });
    land.around(148, 178, () => {
        clearing(land, 148, 178, 12, 9);
        pond(land, 148, 178, 8, 5);
        land.place("bench", 158, 180);
        land.area({name: "Mill pond", kind: "Quiet", danger: 0, work: ["fish"], left: 137, top: 170, columns: 24, rows: 16});
    });
    for (let step = 0; step <= 120; step++) {
        const [x, y] = land.scaled([215 + step / 9, 107 + step * 0.46]), sway = (landNoise(x / 11, y / 11, STREAM_SEED) - HALF) * 7;
        grid.ellipse({x: x + sway, y}, 2.6, 2.6, "water");
    }
    land.around(228, 162, () => pond(land, 228, 162, 9, 5));
    land.around(200, 254, () => plantFields(land));
    land.around(225, 278, () => {
        for (let row = 0; row < 3; row++) for (let column = 0; column < 5; column++) grid.put(212 + column * 5, 272 + row * 4, "orchardTree");
        land.keep({left: 209, top: 270, columns: 28, rows: 13});
        land.area({name: "Orchard", kind: "Resource", danger: 0, work: ["fruit"], left: 209, top: 270, columns: 26, rows: 13});
    });
    for (const [name, left, top] of FREE_LOTS) land.around(left, top, () => {
        clearing(land, left + LOT.columns / 2, top + Math.floor(LOT.rows / 2), 12, 8);
        land.area({name, kind: "Free", danger: 0, work: ["building"], left, top, ...LOT});
    });
}

function layPipe(land: LandBuilder, left: number, top: number, tiles: number, end?: FixtureName): void {
    const {grid} = land, names: readonly FixtureName[] = ["pipeLongA", "pipeLongB", "pipeLongC"];
    const isCrossed = (from: number): boolean => Array.from({length: PIPE_TILES}, (_, x) => from + x).some(x => [-1, 0, 1, 2, 3].some(y => land.isRoad(x, top + y)));
    land.keep({left, top: top - 1, columns: tiles, rows: 5});
    for (let x = left; x < left + tiles; x += PIPE_TILES) {
        if (!isCrossed(x) && (!isCrossed(x + PIPE_TILES) || x + ARCH_TILES > left + tiles)) {
            land.place(names[(x + top) % names.length], x, top);
            continue;
        }
        grid.each({left: x, top: top - 1, columns: ARCH_TILES, rows: 5}, (tileX, tileY) => grid.clear(tileX, tileY));
        land.hang("pipeShade", x, top + 1);
        land.hang("pipeArch", x, top);
        x += PIPE_TILES;
    }
    if (end !== undefined) land.place(end, left + tiles, top);
}

function layPipeDown(land: LandBuilder, left: number, top: number, tiles: number): void {
    const names: readonly FixtureName[] = ["pipeTallA", "pipeTallB", "pipeTallC"];
    land.keep({left: left - 1, top, columns: 5, rows: tiles});
    for (let y = top; y < top + tiles; y += PIPE_TILES) {
        const isCrossed = Array.from({length: PIPE_TILES + 2}, (_, row) => y - 1 + row).some(row => [-1, 0, 1, 2, 3].some(x => land.isRoad(left + x, row)));
        if (!isCrossed) land.place(names[(y + left) % names.length], left, y);
    }
}

export function buildForest(land: LandBuilder): void {
    const {grid} = land;
    land.around(70, 166, () => {
        layPipe(land, 18, 166, 100, "pipeEndRight");
        layPipe(land, 24, 118, 72, "pipeLeftDown");
        layPipeDown(land, 96, 121, 44);
        land.place("pipeEndLeft", 21, 118);
        layPipeDown(land, 50, 173, 28);
    });
    land.around(70, 240, () => {
        land.place("pipeRightDown", 50, 232);
        layPipe(land, 53, 232, 52, "pipeEndRight");
        layPipeDown(land, 50, 239, 60);
        layPipe(land, 18, 304, 88, "pipeEndRight");
    });
    land.around(84, 196, () => {
        clearing(land, 84, 196, 15, 11);
        for (const [name, x, y] of [["hutTeal", 73, 190], ["hutCopper", 91, 186], ["crates", 80, 190], ["spool", 86, 189], ["barrels", 92, 197], ["bench", 76, 200], ["tentCream", 97, 190], ["campfire", 92, 193]] as const) land.place(name, x, y);
        land.area({name: "Woodcutters' camp", kind: "Camp", danger: 1, work: ["trade", "wood"], left: 68, top: 184, columns: 34, rows: 24});
    });
    land.around(40, 142, () => {
        clearing(land, 40, 142, 13, 10);
        grid.eachInEllipse({x: 40, y: 142}, 11, 8, (x, y) => {
            if (!land.isRoad(x, y) && landNoise(x / 3, y / 3, HERB_SEED) > 0.45) grid.put(x, y, "herbs");
        });
    });
    for (const [x, y] of [[112, 138], [60, 356]] as const) land.around(x, y, () => {
        clearing(land, x, y, 9, 8);
        land.place("cooler", x - 3, y - 4);
    });
    land.around(34, 256, () => {
        clearing(land, 34, 256, 13, 11);
        for (const [x, y] of [[28, 250], [41, 251], [27, 262], [40, 263], [34, 247]]) grid.put(x, y, "forestBoulder");
        land.place("signDanger", 44, 252);
        land.area({name: "Creature hollow", kind: "Danger", danger: 2, work: ["creatures"], left: 21, top: 245, columns: 26, rows: 22});
    });
    for (const [x, y, name] of [[117, 250, "Forest pond"], [102, 318, "Root pond"]] as const) land.around(x, y, () => {
        clearing(land, x, y, 11, 8);
        pond(land, x, y, 7, 4);
        land.place("bench", x - 12, y + 1);
        land.area({name, kind: "Quiet", danger: 1, work: ["fish"], left: x - 11, top: y - 8, columns: 22, rows: 16});
    });
    land.around(74, 96, () => {
        clearing(land, 74, 96, 12, 9);
        land.place("tankTeal", 67, 90);
        land.place("tankRed", 79, 92);
    });
}

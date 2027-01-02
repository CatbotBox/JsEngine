import type {LandBuilder} from "./landBuilder";
import type {TileRectangle, TileSpot} from "./landGrid";

export const GATE: TileRectangle = {left: 197, top: 202, columns: 6, rows: 4};
export const CRANKS: readonly TileSpot[] = [{x: 196, y: 211}, {x: 203, y: 211}, {x: 200, y: 219}];
export const SPAWN_AREA: TileRectangle = {left: 196, top: 207, columns: 8, rows: 5};
export const GATE_HALL: TileRectangle = {left: 184, top: 181, columns: 32, rows: 21};

const FRONT: TileRectangle = {left: 183, top: 202, columns: 34, rows: 4};
const HALL_BLOCK: TileRectangle = {left: 183, top: 178, columns: 34, rows: 24};
const TOWN: TileRectangle = {left: 166, top: 174, columns: 68, rows: 76};

const WORKSHOPS_FROM = 186;
const WORKSHOPS_TO = 215;
const WORKSHOPS_TOP = 210;

function pave(land: LandBuilder, rectangle: TileRectangle): void {
    land.grid.each(rectangle, (x, y) => {
        const isCorner = [rectangle.left, rectangle.left + rectangle.columns - 1].includes(x) && [rectangle.top, rectangle.top + rectangle.rows - 1].includes(y);
        if (!isCorner) land.grid.put(x, y, "paving");
    });
}

export const TOWN_MIDDLE: TileSpot = {x: 200, y: 222};

export function buildTown(land: LandBuilder): void {
    land.around(TOWN_MIDDLE.x, TOWN_MIDDLE.y, () => raiseTown(land));
}

function raiseTown(land: LandBuilder): void {
    const {grid} = land;
    land.keep(TOWN);
    pave(land, {left: 192, top: 205, columns: 16, rows: 32});
    pave(land, {left: 183, top: 234, columns: 34, rows: 15});
    pave(land, {left: 174, top: 214, columns: 52, rows: 4});
    pave(land, {left: 176, top: 222, columns: 48, rows: 4});
    grid.fill(HALL_BLOCK, "steelWall");
    grid.fill(GATE_HALL, "worksFloor");
    grid.fill(FRONT, "steelWall");
    land.hang("gateFront", FRONT.left, FRONT.top);
    for (let row = 0; row < 6; row++) for (let column = 0; column < 9; column++) land.hang((["steelRoofA", "steelRoofB"] as const)[(row * 2 + column) % 2], 182 + column * 4, 177 + row * 4);
    land.place("gate", GATE.left, GATE.top);
    for (const {x, y} of CRANKS) land.place("crank", x, y);
    for (const left of [183, 209]) grid.each({left, top: 206, columns: 8, rows: 4}, (x, y) => {
        if (x < WORKSHOPS_FROM || x >= WORKSHOPS_TO || y < WORKSHOPS_TOP - 1) grid.put(x, y, "flowerbed");
    });
    for (const [name, x, y] of [
        ["forge", 186, 210], ["mechanic", 207, 210], ["kitchen", 186, 218], ["healer", 207, 218], ["carpenter", 186, 226], ["store", 207, 226],
        ["jobBoard", 203, 206], ["well", 198, 225],
        ["stallRed", 185, 239], ["stallTeal", 192, 239], ["stallYellow", 204, 239], ["stallGreen", 211, 239], ["bench", 187, 245], ["bench", 210, 245], ["waterPump", 199, 240], ["cart", 192, 245], ["cart", 204, 245], ["crates", 187, 235], ["barrels", 210, 235], ["crates", 213, 243],
        ["hutCopper", 177, 208], ["hutCream", 170, 210], ["hutTeal", 178, 227], ["hutCream", 171, 221], ["hutCopper", 173, 232], ["hutCopper", 219, 208], ["hutTeal", 226, 210], ["hutCream", 219, 227], ["hutTeal", 226, 220], ["hutCream", 222, 234],
        ["crates", 178, 218], ["barrels", 219, 218], ["spool", 179, 236], ["signTown", 169, 218], ["signHeights", 181, 219], ["signTown", 231, 219], ["signFields", 204, 250],
    ] as const) land.place(name, x, y);
    for (const [x, y] of [[193, 217], [206, 217], [193, 225], [206, 225], [184, 235], [215, 235], [184, 247], [215, 247], [175, 218], [224, 218]]) grid.put(x, y, "lamp");
    for (const [left, top] of [[194, 221], [203, 221], [180, 241], [217, 241], [166, 214], [232, 212]] as const) grid.each({left, top, columns: 3, rows: 2}, (x, y) => {
        if (grid.isOpen(x, y)) grid.put(x, y, "flowerbed");
    });
    land.area({name: "Town square", kind: "Trade", danger: 0, work: ["jobs", "trade"], left: 192, top: 206, columns: 16, rows: 28});
    land.area({name: "Market", kind: "Trade", danger: 0, work: ["trade"], left: 183, top: 234, columns: 34, rows: 15});
}

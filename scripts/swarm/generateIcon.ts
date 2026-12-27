import {readFileSync} from "fs";
import {join} from "path";
import {writeAppIconFiles} from "../appIconDrawing";
import {cellMotifIcon, EMPTY_CELL} from "../cellMotifIcon";
import type {IconMotif, Rgb} from "../cellMotifIcon";
import {PROJECT_ICON_FOLDER} from "../../src/toolchain/build/windowBuild";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";

interface SpritePattern {
    readonly rows: readonly string[];
    readonly palette: readonly {readonly char: string, readonly rgb: string}[];
}

interface Stamp {
    readonly sprite: string;
    readonly column: number;
    readonly row: number;
    readonly scale: number;
}

const SWARM_FOLDER = join(REPO_ROOT, "demo", "swarm");
const SPRITES_FOLDER = join(SWARM_FOLDER, "sprites");
const PATTERN_SUFFIX = ".pattern.json";
const MOTIF_CELLS = 16;
const SPRITE_BLANK = " ";
const HEX_RADIX = 16;
const RED_DIGITS = [1, 3] as const, GREEN_DIGITS = [3, 5] as const, BLUE_DIGITS = [5, 7] as const;
const BULLET_SYMBOL = "*";
const BULLET_RGB: Rgb = [255, 255, 128];
const SHIP_SCALE = 2;
const ENEMY_SCALE = 1;

const STAMPS: readonly Stamp[] = [
    {sprite: "interceptor", column: 3, row: 7, scale: SHIP_SCALE},
    {sprite: "swarmer", column: 1, row: 1, scale: ENEMY_SCALE},
    {sprite: "swarmer", column: 12, row: 1, scale: ENEMY_SCALE},
    {sprite: "swarmer", column: 0, row: 5, scale: ENEMY_SCALE},
    {sprite: "swarmer", column: 13, row: 5, scale: ENEMY_SCALE},
    {sprite: "striker", column: 5, row: 1, scale: ENEMY_SCALE},
];
const BULLET_CELLS: readonly (readonly [number, number])[] = [[7, 5], [8, 5]];

function rgbOfHex(hex: string): Rgb {
    const channel = ([from, to]: readonly [number, number]): number => Number.parseInt(hex.slice(from, to), HEX_RADIX);
    return [channel(RED_DIGITS), channel(GREEN_DIGITS), channel(BLUE_DIGITS)];
}

function patternOf(sprite: string): SpritePattern {
    return JSON.parse(readFileSync(join(SPRITES_FOLDER, sprite + PATTERN_SUFFIX), "utf8")) as SpritePattern;
}

function swarmMotif(): IconMotif {
    const grid = Array.from({length: MOTIF_CELLS}, () => Array.from({length: MOTIF_CELLS}, () => EMPTY_CELL));
    const colors: Record<string, Rgb> = {[BULLET_SYMBOL]: BULLET_RGB};
    let nextSymbol = "A".charCodeAt(0);
    for (const stamp of STAMPS) {
        const pattern = patternOf(stamp.sprite);
        const symbols = new Map(pattern.palette.map(entry => {
            const symbol = String.fromCharCode(nextSymbol++);
            colors[symbol] = rgbOfHex(entry.rgb);
            return [entry.char, symbol] as const;
        }));
        pattern.rows.forEach((line, y) => [...line].forEach((char, x) => {
            if (char === SPRITE_BLANK) return;
            for (let dy = 0; dy < stamp.scale; dy++) {
                for (let dx = 0; dx < stamp.scale; dx++) grid[stamp.row + y * stamp.scale + dy][stamp.column + x * stamp.scale + dx] = symbols.get(char)!;
            }
        }));
    }
    for (const [column, row] of BULLET_CELLS) grid[row][column] = BULLET_SYMBOL;
    return {rows: grid.map(cells => cells.join("")), colors};
}

writeAppIconFiles(cellMotifIcon(swarmMotif()), join(SWARM_FOLDER, PROJECT_ICON_FOLDER));

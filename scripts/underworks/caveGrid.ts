export const CAVE_TILES = 400;

const NO_INDEX = -1;
const BLOCK_TILES = 3;
const NEXT_TILES: readonly (readonly [x: number, y: number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export interface TileSpot {
    readonly x: number;
    readonly y: number;
}

export interface TileRectangle {
    readonly left: number;
    readonly top: number;
    readonly columns: number;
    readonly rows: number;
}

export const CaveLetter = {
    Rock: "#",
    SoftRock: "s",
    MachineWall: "M",
    Base: "B",
    Floor: "_",
    RoughFloor: ",",
    PebbleFloor: ";",
    Plate: "=",
    RivetedPlate: "+",
} as const;

export type CaveLetter = typeof CaveLetter[keyof typeof CaveLetter];

const SOLID_LETTERS: readonly CaveLetter[] = [CaveLetter.Rock, CaveLetter.SoftRock, CaveLetter.MachineWall, CaveLetter.Base];

export function isSolidLetter(letter: string): boolean {
    return SOLID_LETTERS.some(solid => solid === letter);
}

export function isWithin({left, top, columns, rows}: TileRectangle, x: number, y: number): boolean {
    return x >= left && y >= top && x < left + columns && y < top + rows;
}

export class CaveGrid {
    private readonly _letters: CaveLetter[] = new Array<CaveLetter>(CAVE_TILES * CAVE_TILES).fill(CaveLetter.Rock);

    public indexOf(x: number, y: number): number {
        return x < 0 || y < 0 || x >= CAVE_TILES || y >= CAVE_TILES ? NO_INDEX : y * CAVE_TILES + x;
    }

    public letterAt(x: number, y: number): CaveLetter {
        const index = this.indexOf(x, y);
        return index === NO_INDEX ? CaveLetter.Rock : this._letters[index];
    }

    public put(x: number, y: number, letter: CaveLetter): void {
        const index = this.indexOf(x, y);
        if (index !== NO_INDEX) this._letters[index] = letter;
    }

    public fill({left, top, columns, rows}: TileRectangle, letter: CaveLetter): void {
        for (let y = top; y < top + rows; y++) for (let x = left; x < left + columns; x++) this.put(x, y, letter);
    }

    public isOpen(x: number, y: number): boolean {
        return !isSolidLetter(this.letterAt(x, y));
    }

    public carveEllipse(centre: TileSpot, radiusX: number, radiusY: number, letter: CaveLetter): void {
        for (let y = Math.floor(centre.y - radiusY); y <= centre.y + radiusY; y++) {
            for (let x = Math.floor(centre.x - radiusX); x <= centre.x + radiusX; x++) {
                if (((x - centre.x) / radiusX) ** 2 + ((y - centre.y) / radiusY) ** 2 <= 1) this.put(x, y, letter);
            }
        }
    }

    public closeNarrowGaps(): void {
        const kept = new Set<number>();
        for (let top = 0; top <= CAVE_TILES - BLOCK_TILES; top++) for (let left = 0; left <= CAVE_TILES - BLOCK_TILES; left++) {
            const block = this.blockAt(left, top);
            if (block.every(({x, y}) => this.isOpen(x, y))) for (const {x, y} of block) kept.add(this.indexOf(x, y));
        }
        this.closeAllExcept(kept);
    }

    public closeUnreachable(starts: readonly TileSpot[]): void {
        this.closeAllExcept(this.reachableFrom(starts));
    }

    public reachableFrom(starts: readonly TileSpot[]): Set<number> {
        const seen = new Set<number>(), open = starts.filter(({x, y}) => this.isOpen(x, y));
        for (let spot = open.pop(); spot !== undefined; spot = open.pop()) {
            const index = this.indexOf(spot.x, spot.y);
            if (seen.has(index)) continue;
            seen.add(index);
            for (const [x, y] of NEXT_TILES) if (this.isOpen(spot.x + x, spot.y + y)) open.push({x: spot.x + x, y: spot.y + y});
        }
        return seen;
    }

    public rowTexts(): string[] {
        return Array.from({length: CAVE_TILES}, (_, y) => this._letters.slice(y * CAVE_TILES, (y + 1) * CAVE_TILES).join(""));
    }

    private blockAt(left: number, top: number): TileSpot[] {
        return Array.from({length: BLOCK_TILES * BLOCK_TILES}, (_, index) => ({x: left + index % BLOCK_TILES, y: top + Math.floor(index / BLOCK_TILES)}));
    }

    private closeAllExcept(kept: ReadonlySet<number>): void {
        this._letters.forEach((letter, index) => {
            if (!isSolidLetter(letter) && !kept.has(index)) this._letters[index] = CaveLetter.Rock;
        });
    }
}

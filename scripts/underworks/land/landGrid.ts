import {LAND_TILES} from "../art/landLook";

export const GAP_TILES = 3;

const NO_INDEX = -1;
const MOST_ROUNDS = 12;
const SMOOTH_ROUNDS = 3;
const LONELY_BELOW = 4;
const NEXT_TILES: readonly (readonly [x: number, y: number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const LETTER_OF: ReadonlyMap<string, string> = new Map(LAND_TILES.map(({tile, letter}) => [tile, letter]));
const SPEC_OF = new Map(LAND_TILES.map(spec => [spec.letter, spec]));
const NATURAL_TILES = ["thicket", "paleRock", "darkRock", "scrapHeap", "meadowTree", "forestTree", "heathTree", "orchardTree", "meadowBoulder", "forestBoulder", "heathBoulder", "underBoulder", "water", "softRock", "ancientTree", "stoneBlocks", "paleBlocks", "heathOre", "underOre", "underCrystal", "ashTree"];
const OPEN_ON: Readonly<Record<string, string>> = {meadow: "meadow", forest: "forestFloor", heath: "heath", cinder: "cinder", underFloor: "underFloor", field: "soil", ash: "ash", paving: "paving", plates: "plates", worksFloor: "worksFloor", track: "track", bridge: "bridge", underPlates: "underPlates"};
const BASE_ON: Readonly<Record<string, string>> = {meadow: "meadowBase", forest: "forestBase", heath: "heathBase", cinder: "cinderBase", ash: "underBase", paving: "pavingBase", plates: "platesBase", worksFloor: "worksBase", underFloor: "underBase", field: "meadowBase", track: "meadowBase", underPlates: "underBase", leaves: "forestBase", scrap: "cinderBase", darkRock: "underBase", paleRock: "heathBase"};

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

export function letterOf(tile: string): string {
    const letter = LETTER_OF.get(tile);
    if (letter === undefined) throw new Error(`the land has no tile "${tile}"`);
    return letter;
}

export function isWithin({left, top, columns, rows}: TileRectangle, x: number, y: number): boolean {
    return x >= left && y >= top && x < left + columns && y < top + rows;
}

export function grown({left, top, columns, rows}: TileRectangle, tiles: number): TileRectangle {
    return {left: left - tiles, top: top - tiles, columns: columns + 2 * tiles, rows: rows + 2 * tiles};
}

export class LandGrid {
    public shift: TileSpot = {x: 0, y: 0};
    private readonly _tiles: string[];

    public constructor(private readonly _tilesAcross: number) {
        this._tiles = new Array<string>(_tilesAcross * _tilesAcross).fill("thicket");
    }

    public tileAt(x: number, y: number): string {
        const index = this.indexOf(x, y);
        return index === NO_INDEX ? "thicket" : this._tiles[index];
    }

    public groundAt(x: number, y: number): string {
        return SPEC_OF.get(letterOf(this.tileAt(x, y)))!.ground;
    }

    public put(x: number, y: number, tile: string): void {
        const index = this.indexOf(x, y);
        if (index !== NO_INDEX) this._tiles[index] = tile;
    }

    public each(rectangle: TileRectangle, visit: (x: number, y: number) => void): void {
        for (let y = rectangle.top; y < rectangle.top + rectangle.rows; y++) for (let x = rectangle.left; x < rectangle.left + rectangle.columns; x++) visit(x, y);
    }

    public fill(rectangle: TileRectangle, tile: string): void {
        this.each(rectangle, (x, y) => this.put(x, y, tile));
    }

    public ellipse(centre: TileSpot, radiusX: number, radiusY: number, tile: string): void {
        this.eachInEllipse(centre, radiusX, radiusY, (x, y) => this.put(x, y, tile));
    }

    public eachInEllipse(centre: TileSpot, radiusX: number, radiusY: number, visit: (x: number, y: number) => void): void {
        for (let y = Math.floor(centre.y - radiusY); y <= centre.y + radiusY; y++) for (let x = Math.floor(centre.x - radiusX); x <= centre.x + radiusX; x++) {
            if (((x - centre.x) / radiusX) ** 2 + ((y - centre.y) / radiusY) ** 2 <= 1) visit(x, y);
        }
    }

    public isOpen(x: number, y: number): boolean {
        return this.indexOf(x, y) !== NO_INDEX && SPEC_OF.get(letterOf(this.tileAt(x, y)))!.solid !== true;
    }

    public blockUnder(x: number, y: number): void {
        this.put(x, y, BASE_ON[this.groundAt(x, y)] ?? "meadowBase");
    }

    public clear(x: number, y: number): void {
        if (NATURAL_TILES.includes(this.tileAt(x, y))) this.put(x, y, OPEN_ON[this.groundAt(x, y)] ?? this.openTileNear(x, y));
    }

    public hasRoomAround(x: number, y: number, tiles: number): boolean {
        for (let down = -tiles; down <= tiles; down++) for (let right = -tiles; right <= tiles; right++) if (!this.isOpen(x + right, y + down)) return false;
        return true;
    }

    public smoothHeaps(): void {
        const heaps = ["thicket", "scrapHeap", "paleRock", "darkRock"];
        for (let round = 0; round < SMOOTH_ROUNDS; round++) {
            const lonely: TileSpot[] = [];
            this.each({left: 1, top: 1, columns: this._tilesAcross - 2, rows: this._tilesAcross - 2}, (x, y) => {
                const tile = this.tileAt(x, y);
                if (!heaps.includes(tile)) return;
                let same = -1;
                for (let down = -1; down <= 1; down++) for (let right = -1; right <= 1; right++) same += Number(this.tileAt(x + right, y + down) === tile);
                if (same < LONELY_BELOW) lonely.push({x, y});
            });
            for (const {x, y} of lonely) this.clear(x, y);
        }
    }

    public widenGaps(): void {
        for (let round = 0; round < MOST_ROUNDS; round++) {
            const narrow = this.narrowTiles();
            if (narrow.length === 0) return;
            for (const {x, y} of narrow) {
                const around = [-1, 0, 1].flatMap(down => [-1, 0, 1].map(right => ({x: x + right, y: y + down}))).filter(spot => NATURAL_TILES.includes(this.tileAt(spot.x, spot.y)));
                if (around.length === 0 || round > MOST_ROUNDS / 2) this.close(x, y);
                else for (const spot of around) this.clear(spot.x, spot.y);
            }
        }
        for (let narrow = this.narrowTiles(); narrow.length > 0; narrow = this.narrowTiles()) for (const {x, y} of narrow) this.close(x, y);
    }

    public closeUnreachable(reached: ReadonlySet<number>): void {
        this._tiles.forEach((_, index) => {
            const x = index % this._tilesAcross, y = Math.floor(index / this._tilesAcross);
            if (this.isOpen(x, y) && !reached.has(index)) this.close(x, y);
        });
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
        return Array.from({length: this._tilesAcross}, (_, y) => this._tiles.slice(y * this._tilesAcross, (y + 1) * this._tilesAcross).map(letterOf).join(""));
    }

    private close(x: number, y: number): void {
        const solid: Readonly<Record<string, string>> = {forest: "thicket", meadow: "thicket", heath: "paleRock", cinder: "scrapHeap", underFloor: "darkRock", underPlates: "darkRock", worksFloor: "worksBase", track: "thicket", ash: "ashTree"};
        this.put(x, y, solid[this.groundAt(x, y)] ?? BASE_ON[this.groundAt(x, y)] ?? "thicket");
    }

    private openTileNear(x: number, y: number): string {
        for (const [right, down] of NEXT_TILES) {
            const ground = OPEN_ON[this.groundAt(x + right, y + down)];
            if (ground !== undefined) return ground;
        }
        return "underFloor";
    }

    private narrowTiles(): TileSpot[] {
        const isBlock = (left: number, top: number): boolean => {
            for (let y = top; y < top + GAP_TILES; y++) for (let x = left; x < left + GAP_TILES; x++) if (!this.isOpen(x, y)) return false;
            return true;
        }, narrow: TileSpot[] = [], roomy = new Uint8Array(this._tiles.length);
        for (let top = 0; top <= this._tilesAcross - GAP_TILES; top++) for (let left = 0; left <= this._tilesAcross - GAP_TILES; left++) {
            if (isBlock(left, top)) for (let y = top; y < top + GAP_TILES; y++) roomy.fill(1, y * this._tilesAcross + left, y * this._tilesAcross + left + GAP_TILES);
        }
        roomy.forEach((isRoomy, index) => {
            const x = index % this._tilesAcross, y = Math.floor(index / this._tilesAcross);
            if (isRoomy === 0 && this.isOpen(x, y)) narrow.push({x, y});
        });
        return narrow;
    }

    private indexOf(tileX: number, tileY: number): number {
        const x = tileX + this.shift.x, y = tileY + this.shift.y;
        return x < 0 || y < 0 || x >= this._tilesAcross || y >= this._tilesAcross ? NO_INDEX : y * this._tilesAcross + x;
    }
}

import type {LandAreaKind, LandBiome} from "../../../demo/underworks/scripts/land/landComponents";
import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";
import {Random} from "../../../src/engine/math";
import {FIXTURES} from "../art/fixtures";
import type {FixtureName} from "../art/fixtures";
import {BiomeMap} from "./biomes";
import {isWithin, LandGrid} from "./landGrid";
import type {TileRectangle, TileSpot} from "./landGrid";

const ROAD_STEP_TILES = 0.5;
const WOBBLE_TILES = 14;
const WOBBLE_SEED = 61;
const WOBBLE_PATCH_TILES = 17;
const FULL_WOBBLE_TILES = 40;
const HALF = 0.5;
const NO_SHIFT: TileSpot = {x: 0, y: 0};

export interface PlacedFixture {
    readonly name: FixtureName;
    readonly left: number;
    readonly top: number;
    readonly roof?: TileRectangle;
}

export interface ResourceSpot extends TileSpot {
    readonly kind: string;
    readonly tier: number;
    readonly radius: number;
}

export interface NamedArea extends TileRectangle {
    readonly name: string;
    readonly kind: LandAreaKind;
    readonly biome: LandBiome;
    readonly danger: number;
    readonly work: readonly string[];
    readonly resources: ResourceSpot[];
}

export interface AreaPlan extends TileRectangle {
    readonly name: string;
    readonly kind: LandAreaKind;
    readonly danger: number;
    readonly work: readonly string[];
}

export class LandBuilder {
    public readonly grid: LandGrid;
    public readonly biomes: BiomeMap;
    public readonly random: Random;
    public readonly fixtures: PlacedFixture[] = [];
    public readonly areas: NamedArea[] = [];
    private readonly _kept: TileRectangle[] = [];
    private readonly _roads = new Set<number>();

    public constructor(seed: number, public readonly tilesAcross: number) {
        this.random = new Random(seed);
        this.grid = new LandGrid(tilesAcross);
        this.biomes = new BiomeMap(tilesAcross);
    }

    public around(x: number, y: number, build: () => void): void {
        const before = this.grid.shift, {scale} = this.biomes;
        this.grid.shift = {x: Math.round(x * scale) - x, y: Math.round(y * scale) - y};
        build();
        this.grid.shift = before;
    }

    public biomeAt(x: number, y: number): LandBiome {
        return this.biomes.at(x + this.grid.shift.x, y + this.grid.shift.y);
    }

    public sizeOf(name: FixtureName): {readonly columns: number, readonly rows: number} {
        const {columns, rows} = FIXTURES[name]();
        return {columns, rows};
    }

    public hang(name: FixtureName, left: number, top: number, roof?: TileRectangle): void {
        const at = {name, left: left + this.grid.shift.x, top: top + this.grid.shift.y};
        this.fixtures.push(roof === undefined ? at : {...at, roof: this.shifted(roof)});
    }

    public place(name: FixtureName, left: number, top: number): void {
        const {columns, rows} = this.sizeOf(name);
        this.grid.each({left, top, columns, rows}, (x, y) => this.grid.blockUnder(x, y));
        this.hang(name, left, top);
    }

    public tryPlace(name: FixtureName, left: number, top: number, roomTiles: number): boolean {
        const {columns, rows} = this.sizeOf(name);
        for (let y = top - roomTiles; y < top + rows + roomTiles; y++) for (let x = left - roomTiles; x < left + columns + roomTiles; x++) if (!this.grid.isOpen(x, y) || this.isRoad(x, y)) return false;
        this.place(name, left, top);
        return true;
    }

    public keep(rectangle: TileRectangle): void {
        this._kept.push(this.shifted(rectangle));
    }

    public isKept(x: number, y: number): boolean {
        return this._kept.some(rectangle => isWithin(rectangle, x + this.grid.shift.x, y + this.grid.shift.y));
    }

    public isRoad(x: number, y: number): boolean {
        return this._roads.has((y + this.grid.shift.y) * this.tilesAcross + x + this.grid.shift.x);
    }

    public area({name, kind, danger, work, ...rectangle}: AreaPlan, resources: readonly ResourceSpot[] = []): void {
        const shifted = this.shifted(rectangle), {shift} = this.grid;
        this.areas.push({name, kind, danger, work, ...shifted, biome: this.biomes.at(shifted.left + shifted.columns * HALF, shifted.top + shifted.rows * HALF), resources: resources.map(spot => ({...spot, x: spot.x + shift.x, y: spot.y + shift.y}))});
    }

    public road(stops: readonly (readonly [x: number, y: number])[], widthTiles: number, tileAt: (x: number, y: number) => string): void {
        for (let stop = 1; stop < stops.length; stop++) {
            const [fromX, fromY] = this.scaled(stops[stop - 1]), [toX, toY] = this.scaled(stops[stop]), length = Math.hypot(toX - fromX, toY - fromY), steps = Math.ceil(length / ROAD_STEP_TILES);
            for (let step = 0; step <= steps; step++) {
                const share = step / steps, bend = Math.sin(share * Math.PI) * Math.min(1, length / FULL_WOBBLE_TILES);
                const sway = (landNoise((fromX + (toX - fromX) * share) / WOBBLE_PATCH_TILES, (fromY + (toY - fromY) * share) / WOBBLE_PATCH_TILES, WOBBLE_SEED) - HALF) * WOBBLE_TILES * bend;
                const x = fromX + (toX - fromX) * share - (toY - fromY) / length * sway, y = fromY + (toY - fromY) * share + (toX - fromX) / length * sway;
                this.grid.eachInEllipse({x, y}, widthTiles * HALF, widthTiles * HALF, (tileX, tileY) => {
                    this.grid.put(tileX, tileY, tileAt(tileX, tileY));
                    this._roads.add(tileY * this.tilesAcross + tileX);
                });
            }
        }
    }

    public scaled([x, y]: readonly [x: number, y: number]): readonly [x: number, y: number] {
        return [x * this.biomes.scale, y * this.biomes.scale];
    }

    private shifted({left, top, columns, rows}: TileRectangle): TileRectangle {
        const {x, y} = this.grid.shift ?? NO_SHIFT;
        return {left: left + x, top: top + y, columns, rows};
    }
}

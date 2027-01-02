import {LandBiome} from "../../../demo/underworks/scripts/land/landComponents";
import {landNoise} from "../../../demo/underworks/scripts/land/landNoise";

export const DRAWN_TILES_ACROSS = 400;

const WARP_TILES = 34;
const WARP_PATCH_TILES = 31;
const MINGLING_TILES = 17;
const MINGLING_PATCH_TILES = 5;
const HEIGHTS_BELOW = 104;
const HEIGHTS_FROM = 98;
const HEIGHTS_TO = 306;
const FOREST_TO = 134;
const HALLS_FROM = 268;
const UNDERGROUND_BELOW = 292;
const UNDERGROUND_FROM = 132;
const HALF = 0.5;
const SEEDS = {warpX: 21, warpY: 22, minglingX: 31, minglingY: 32} as const;
const TOWN = {x: 200, y: 222} as const;
const TILES_PER_TIER = [78, 122, 166] as const;

function swayed(x: number, y: number, warpSeed: number, minglingSeed: number): number {
    return (landNoise(x / WARP_PATCH_TILES, y / WARP_PATCH_TILES, warpSeed) - HALF) * WARP_TILES + (landNoise(x / MINGLING_PATCH_TILES, y / MINGLING_PATCH_TILES, minglingSeed) - HALF) * MINGLING_TILES;
}

export class BiomeMap {
    public readonly scale: number;
    private readonly _biomes: readonly LandBiome[];

    public constructor(public readonly tilesAcross: number) {
        this.scale = tilesAcross / DRAWN_TILES_ACROSS;
        this._biomes = Array.from({length: tilesAcross * tilesAcross}, (_, index) => this.biomeFrom(index % tilesAcross, Math.floor(index / tilesAcross)));
    }

    public at(x: number, y: number): LandBiome {
        const last = this.tilesAcross - 1, column = Math.max(0, Math.min(last, Math.round(x))), row = Math.max(0, Math.min(last, Math.round(y)));
        return this._biomes[row * this.tilesAcross + column];
    }

    public tierAt(x: number, y: number): number {
        const tiles = Math.hypot(x / this.scale - TOWN.x, y / this.scale - TOWN.y);
        return 1 + TILES_PER_TIER.filter(farther => tiles > farther).length;
    }

    private biomeFrom(x: number, y: number): LandBiome {
        const atX = (x + swayed(x, y, SEEDS.warpX, SEEDS.minglingX)) / this.scale, atY = (y + swayed(x, y, SEEDS.warpY, SEEDS.minglingY) * HALF) / this.scale;
        if (atY > UNDERGROUND_BELOW && atX > UNDERGROUND_FROM) return LandBiome.Underground;
        if (atY < HEIGHTS_BELOW && atX > HEIGHTS_FROM && atX < HEIGHTS_TO) return LandBiome.Heights;
        return atX < FOREST_TO ? LandBiome.Forest : atX > HALLS_FROM ? LandBiome.Halls : LandBiome.Meadow;
    }
}

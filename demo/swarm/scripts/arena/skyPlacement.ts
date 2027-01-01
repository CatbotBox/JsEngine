import {HALF} from "@jsengine/engine/math";
import type {Sprite} from "@jsengine/engine/rendering/2d";
import type {LocalPosition} from "@jsengine/engine/translation";
import type {SkyConfig, SkySector} from "../../generated/resources";
import type {SwarmArena} from "./arena";
import {wrappedFraction} from "./starPlacement";

const FIRST_WAVE = 1;
const TILE_COLUMNS = 3;
const TILE_ROWS = 4;
export const PLANET_TILE = TILE_COLUMNS * TILE_ROWS;

export function sectorOfWave(wave: number, wavesPerSector: number, sectors: number): number {
    return Math.floor(Math.max(0, wave - FIRST_WAVE) / wavesPerSector) % sectors;
}

export function placePlanet(sector: SkySector, arena: SwarmArena, sprite: Sprite, position: LocalPosition): void {
    sprite.image = sector.planet;
    position.x = sector.planetAcross * arena.view.widthUnits - arena.swayXUnits * sector.planetParallax;
    position.y = sector.planetDown * arena.view.heightUnits - arena.swayYUnits * sector.planetParallax;
}

export function placeTile(sector: SkySector, sky: SkyConfig, tile: number, elapsedSeconds: number, arena: SwarmArena, sprite: Sprite, position: LocalPosition): void {
    const image = sector.nebula;
    sprite.image = image;
    if (image === undefined) return;
    const width = image.widthUnits, height = image.heightUnits;
    const across = wrappedFraction((elapsedSeconds * sky.driftXUnitsPerSecond - arena.swayXUnits * sky.parallax) / width);
    const down = wrappedFraction((elapsedSeconds * sky.driftYUnitsPerSecond - arena.swayYUnits * sky.parallax) / height);
    position.x = (tile % TILE_COLUMNS - TILE_COLUMNS * HALF + across) * width;
    position.y = (Math.floor(tile / TILE_COLUMNS) - TILE_ROWS * HALF + down) * height;
}

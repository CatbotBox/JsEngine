import {createSystems, World} from "../core";
import {ParticleEffect, ParticleLayer, PARTICLE_SPRITE_SYSTEMS, PARTICLE_SYSTEMS, particlesOf} from "../particles";
import {Color} from "../rendering/color";
import {SpriteCrowd} from "../rendering/2d/spriteCrowd";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH, WorldViewRect, worldViewRectInto} from "../rendering/screenUnits";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {LocalPosition, LocalToWorld} from "../translation";
import {TileMap} from "./tileMap";
import {tileArea} from "./tileArea";
import {PIECE_TILES} from "./tilePiece";
import {TILE_MAP_SYSTEMS, TileMapSpriteSystem} from "./tileMapSpriteSystem";
import {TileMapSystem} from "./tileMapSystem";
import {TileKind, TileSet} from "./tileSet";

const STEP_MS = 100;
const TILES_IN_SHEET = 20;
const RED_BYTES = 4;
const VIEW_UNITS = 20;

interface Painted {
    readonly image: SpriteImage;
    readonly x: number;
    readonly y: number;
}

function numberedSheet(): SpriteImage {
    return SpriteImage.fromPixels(TILES_IN_SHEET, 1, Uint8Array.from({length: TILES_IN_SHEET * RED_BYTES}, (_, byte) => byte % RED_BYTES === 0 ? byte / RED_BYTES : 255));
}

function worldWith(rows: string[], tiles: Partial<TileKind>[]): {readonly world: World, readonly map: TileMap} {
    const world = new World({platform: new MemoryPlatform()}), tileSet = Object.assign(new TileSet(), {image: numberedSheet(), tileWidthPx: 1, tileHeightPx: 1, tiles: tiles.map(tile => Object.assign(new TileKind(), tile))});
    createSystems(world, [...TILE_MAP_SYSTEMS, ...PARTICLE_SYSTEMS, ...PARTICLE_SPRITE_SYSTEMS]);
    const map = Object.assign(new TileMap(), {tileSet, areas: [tileArea(rows)]}), entity = world.entityManager.createEntity("map", [map, new LocalPosition(), new LocalToWorld()]);
    world.step(STEP_MS);
    return {world, map: world.entityManager.getComponent<TileMap>(entity, TileMap)!};
}

function paintedIn(world: World, centreX = 0, centreY = 0): Painted[] {
    const painted: Painted[] = [], view = worldViewRectInto(new WorldViewRect(), centreX, centreY, VIEW_UNITS, VIEW_UNITS / SCREEN_UNIT_HEIGHT_PER_WIDTH);
    world.resources.tryGet(SpriteCrowd)?.paintInto({drawObject: ({image}, x, y) => painted.push({image: image!, x: x + view.xMin, y: y + view.yMin})}, view);
    return painted;
}

function cellsShownIn({image: {sizeX, rgba}}: Painted): number[][] {
    const cells = Array.from({length: rgba.length / RED_BYTES}, (_, pixel) => rgba[pixel * RED_BYTES + RED_BYTES - 1] === 0 ? 0 : rgba[pixel * RED_BYTES]);
    return Array.from({length: cells.length / sizeX}, (_, row) => cells.slice(row * sizeX, (row + 1) * sizeX));
}

describe("TileMapPainter", () => {
    test("only the pieces in view are drawn, and only the piece with a changed tile is drawn anew", () => {
        const side = 4 * PIECE_TILES, {world, map} = worldWith(Array.from({length: side}, () => "#".repeat(side)), [{letter: "#", name: "rock"}, {letter: "x", name: "hole", cell: 1}]);
        const corner = paintedIn(world), middle = paintedIn(world, PIECE_TILES, PIECE_TILES);
        expect([corner.map(({x, y}) => [x, y]), middle.map(({x, y}) => [x, y])]).toEqual([[[0, 0]], [[0, 0], [16, 0], [0, 16], [16, 16]]]);
        map.setTile(map.cellIn(PIECE_TILES + 3, 5), "hole");
        const changed = paintedIn(world, PIECE_TILES, PIECE_TILES);
        expect(changed.map(({image}, index) => image === middle[index].image)).toEqual([true, false, true, true]);
        expect(cellsShownIn(changed[1])[5][3]).toBe(1);
    });

    test("a tile with edges takes its picture from its four neighbours, and nothing lies beyond the last tile", () => {
        const {world} = worldWith([".....", ".###.", "..#..", "#...."], [{letter: "#", name: "rock", cell: 1, edges: true}]);
        expect(cellsShownIn(paintedIn(world)[0]).slice(0, 4).map(row => row.slice(0, 5))).toEqual([[0, 0, 0, 0, 0], [0, 3, 15, 9, 0], [0, 0, 2, 0, 0], [1, 0, 0, 0, 0]]);
    });

    test("animated tiles play over their map, and particles are drawn beside it", () => {
        const {world} = worldWith(["#~"], [{letter: "#", name: "rock"}, {letter: "~", name: "water", cell: 5, frames: 3, frameMs: STEP_MS}]), shown: number[] = [];
        for (let step = 0; step < 4; step++) {
            shown.push(cellsShownIn(paintedIn(world)[1])[0][0]);
            world.step(STEP_MS);
        }
        expect(shown).toEqual([6, 7, 5, 6]);
        particlesOf(world).burst(Object.assign(new ParticleEffect(), {layers: [Object.assign(new ParticleLayer(), {image: SpriteImage.solid(2, 2, Color.BLACK)})]}), 1, 1);
        world.step(STEP_MS);
        expect(paintedIn(world).length).toBe(3);
        world.stop();
        expect(world.resources.tryGet(SpriteCrowd)).toBeUndefined();
    });

    test("tiles left of and above their entity are drawn there, animated ones too", () => {
        const {world, map} = worldWith(["#~"], [{letter: "#", name: "rock"}, {letter: "~", name: "water", cell: 5, frames: 2, frameMs: STEP_MS}]);
        map.areas = [tileArea(["#~"], -3, -2)];
        expect(paintedIn(world).map(({x, y}) => [x, y])).toEqual([[-PIECE_TILES, -PIECE_TILES], [-2, -2]]);
    });

    test("an animated tile moves on once per frame however often its system runs, and rests while the map's gameplay is held", () => {
        const {world} = worldWith(["~"], [{letter: "~", name: "water", cell: 5, frames: 3, frameMs: STEP_MS}]), shownCell = (): number => cellsShownIn(paintedIn(world).at(-1)!)[0][0];
        const drawing = world.getOrCreateSystem(TileMapSpriteSystem), before = shownCell();
        for (let times = 0; times < 2; times++) drawing.update();
        expect([drawing.derivesOnlyPresentation(), before, shownCell()]).toEqual([true, 6, 6]);
        world.getOrCreateSystem(TileMapSystem).enabled = false;
        world.step(STEP_MS);
        expect(shownCell()).toBe(6);
        world.getOrCreateSystem(TileMapSystem).enabled = true;
        world.step(STEP_MS);
        expect(shownCell()).toBe(7);
    });

    test("zoomed out over tiles that are very far apart, only the pieces that hold tiles are looked at", () => {
        const {world, map} = worldWith(["#"], [{letter: "#", name: "rock"}]), painted: number[] = [], far = 900_000;
        map.setTile(map.cellIn(far, far), "rock");
        world.resources.tryGet(SpriteCrowd)?.paintInto({drawObject: (_, x) => painted.push(x)}, worldViewRectInto(new WorldViewRect(), far / 2, far / 2, far * 2, far * 2));
        expect(painted.length).toBe(2);
    });
});

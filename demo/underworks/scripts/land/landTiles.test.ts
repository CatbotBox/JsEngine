import {World} from "@jsengine/engine/core";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {tileArea, TileKind, TileMap, TileSet} from "@jsengine/engine/tileMaps";
import {LandGround} from "./groundComponents";
import {LandTiles} from "./landTiles";

const BODY_RADIUS_UNITS = 0.7;
const ROUNDING_STEP_UNITS = 1 / 64;
const CORNER_UNITS = 3;
const ANGLES = 200;
const QUARTER_TURN_RAD = Math.PI / 2;

function rounded(value: number): number {
    return Math.round(value / ROUNDING_STEP_UNITS) * ROUNDING_STEP_UNITS;
}

function landWithOneRock(): LandTiles {
    const world = new World({platform: new MemoryPlatform()}), rock = Object.assign(new TileKind(), {letter: "#", name: "rock", solid: true});
    const map = Object.assign(new TileMap(), {tileSet: Object.assign(new TileSet(), {tiles: [rock]}), areas: [tileArea(["......", "......", "..#...", "......", "......", "......"])]});
    world.entityManager.createEntity("land", [new LandGround(), map]);
    const land = new LandTiles();
    land.find(world);
    return land;
}

describe("a saved place", () => {
    test("at a corner still has room after it was rounded", () => {
        const land = landWithOneRock(), places = Array.from({length: ANGLES}, (_, index) => {
            const angle = index / ANGLES * QUARTER_TURN_RAD;
            return {x: rounded(CORNER_UNITS + Math.cos(angle) * BODY_RADIUS_UNITS), y: rounded(CORNER_UNITS + Math.sin(angle) * BODY_RADIUS_UNITS)};
        });
        expect(places.some(({x, y}) => !land.hasRoomAt(x, y, BODY_RADIUS_UNITS))).toBe(true);
        expect(places.every(({x, y}) => land.hasRoomAtRounded(x, y, BODY_RADIUS_UNITS, ROUNDING_STEP_UNITS))).toBe(true);
    });

    test("inside a rock has no room", () => {
        expect(landWithOneRock().hasRoomAtRounded(2.5, 2.5, BODY_RADIUS_UNITS, ROUNDING_STEP_UNITS)).toBe(false);
    });
});

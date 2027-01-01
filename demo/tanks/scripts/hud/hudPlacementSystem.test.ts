import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, NO_COVERED_SCREEN_EDGES, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSafeArea, ScreenSize} from "@jsengine/engine/rendering";
import type {CoveredScreenEdges} from "@jsengine/engine/rendering";
import {UiLayoutSystem, UiOffset, UiRect, UiSize, UiWholeScreen} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/resources";
import {TanksHud} from "./hudComponents";
import {HudPlacementSystem} from "./hudPlacementSystem";

const ARENA_WIDTH = 80;
const ARENA_ROWS = 23;
const MARGIN_X = 10;
const MARGIN_ROWS = 2;
const SCREEN_WIDTH = ARENA_WIDTH + MARGIN_X + MARGIN_X;
const SCREEN_ROWS = ARENA_ROWS + MARGIN_ROWS + MARGIN_ROWS;
const BESIDE_ARENA = 6;
const OVER_ARENA = 14;
const HOME_BAR = 3;
const SMALL_WIDTH = 60;
const SMALL_ROWS = 20;
const WHOLE = 1;

type Quad = readonly [number, number, number, number];

function coveredUnits(width: number, rows: number, left: number, top: number, right: number, bottom: number): CoveredScreenEdges {
    return {left: left / width, top: top / rows, right: right / width, bottom: bottom / rows};
}

describe("the tanks HUD on a screen with covered edges", () => {
    let world: World;
    let screenSize: ScreenSize;
    let hud: Entity;

    function shownWith(width: number, rows: number, covered: CoveredScreenEdges): Quad {
        screenSize.x = width;
        screenSize.y = rows;
        world.resources.getOrCreate(ScreenSafeArea).cover(covered);
        world.step();
        const rect = world.entityManager.getComponent<UiRect>(hud, UiRect)!;
        return [rect.x, rect.y, rect.width, rect.height];
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.resources.insert(Object.assign(new TanksConfig(), {viewWidthUnits: ARENA_WIDTH, viewHeightUnits: ARENA_ROWS * SCREEN_UNIT_HEIGHT_PER_WIDTH}));
        createSystems(world, [HudPlacementSystem, UiLayoutSystem]);
        const entityManager = world.entityManager;
        screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        hud = entityManager.createEntity("hud", [new UiOffset(), new UiSize(), new UiWholeScreen()]);
        entityManager.createEntity("hudParts", [Object.assign(new TanksHud(), {hud})]);
    });

    test("it covers the arena when the covered edges lie beside the arena", () => {
        const overArena: Quad = [MARGIN_X, MARGIN_ROWS, ARENA_WIDTH, ARENA_ROWS];
        expect(shownWith(SCREEN_WIDTH, SCREEN_ROWS, NO_COVERED_SCREEN_EDGES)).toEqual(overArena);
        expect(shownWith(SCREEN_WIDTH, SCREEN_ROWS, coveredUnits(SCREEN_WIDTH, SCREEN_ROWS, BESIDE_ARENA, MARGIN_ROWS, BESIDE_ARENA, MARGIN_ROWS))).toEqual(overArena);
    });

    test("it is cut by the covered edges that reach over the arena, and only while they do", () => {
        const covered = coveredUnits(SCREEN_WIDTH, SCREEN_ROWS, OVER_ARENA, HOME_BAR, OVER_ARENA, HOME_BAR);
        expect(shownWith(SCREEN_WIDTH, SCREEN_ROWS, covered)).toEqual([OVER_ARENA, HOME_BAR, SCREEN_WIDTH - OVER_ARENA - OVER_ARENA, SCREEN_ROWS - HOME_BAR - HOME_BAR]);
        expect(shownWith(SCREEN_WIDTH, SCREEN_ROWS, NO_COVERED_SCREEN_EDGES)).toEqual([MARGIN_X, MARGIN_ROWS, ARENA_WIDTH, ARENA_ROWS]);
    });

    test("a notch on one side of a screen smaller than the arena cuts only that side", () => {
        expect(shownWith(SMALL_WIDTH, SMALL_ROWS, coveredUnits(SMALL_WIDTH, SMALL_ROWS, BESIDE_ARENA, 0, 0, HOME_BAR)))
            .toEqual([BESIDE_ARENA, 0, SMALL_WIDTH - BESIDE_ARENA, SMALL_ROWS - HOME_BAR]);
    });

    test("a covered edge wider than the arena leaves an empty HUD, never a negative one", () => {
        const [, , width] = shownWith(SMALL_WIDTH, SMALL_ROWS, {...NO_COVERED_SCREEN_EDGES, left: WHOLE});
        expect(width).toBe(0);
    });
});

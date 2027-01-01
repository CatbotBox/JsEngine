import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, NO_COVERED_SCREEN_EDGES, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSafeArea, ScreenSize} from "@jsengine/engine/rendering";
import type {CoveredScreenEdges} from "@jsengine/engine/rendering";
import {LocalToWorld} from "@jsengine/engine/translation";
import {UiLayoutSystem, UiOffset, UiRect, UiScale, UiSize, UiWholeScreen} from "@jsengine/engine/ui";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {SwarmHud} from "../ui/hud/hudComponents";
import {SwarmArenaSystem} from "./arena";
import {SwarmArenaFrame} from "./arenaComponents";
import {SwarmArenaFrameSystem} from "./arenaFrame";

const ARENA_WIDTH = 160;
const ARENA_ROWS = 50;
const PHONE_WIDTH = 100;
const PHONE_ROWS = 40;
const TALL_ROWS = 80;
const WIDE_WIDTH = 200;
const BORDER = 1;
const NOTCH = 8;
const HOME_BAR = 3;
const NOTCH_BESIDE_ARENA = 10;
const NOTCH_OVER_ARENA = 30;
const ARENA_MARGIN = (WIDE_WIDTH - ARENA_WIDTH) / 2;
const PLAIN_SCALE = 1;
const DOUBLE_SCALE = 2;
const PHONE_COVERED: CoveredScreenEdges = {...NO_COVERED_SCREEN_EDGES, left: NOTCH / PHONE_WIDTH, bottom: HOME_BAR / PHONE_ROWS};
const BAR_NAMES = ["top", "bottom", "left", "right", "border"] as const;

type Quad = readonly [number, number, number, number];

describe("the arena frame on a screen with covered edges", () => {
    let world: World;
    let screenSize: ScreenSize;
    let hud: Entity;
    let bars: Entity[];

    function placed(name: string, scale = PLAIN_SCALE): Entity {
        return world.entityManager.createEntity(name, [new UiOffset(), new UiSize(), new UiWholeScreen(), Object.assign(new UiScale(), {scale})]);
    }

    function start(uiScale: number): void {
        world = new World({platform: new MemoryPlatform()});
        const config = Object.assign(new SwarmConfig(), {uiScale});
        config.arena.widthUnits = ARENA_WIDTH;
        config.arena.heightUnits = ARENA_ROWS * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        world.resources.insert(config);
        createSystems(world, [SwarmArenaSystem, SwarmArenaFrameSystem, UiLayoutSystem]);
        const entityManager = world.entityManager;
        screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera(), new LocalToWorld()]), ScreenSize)!;
        hud = placed("hud", uiScale);
        entityManager.createEntity("hudParts", [Object.assign(new SwarmHud(), {hud})]);
        bars = BAR_NAMES.map(name => placed(name));
        const [top, bottom, left, right, border] = bars;
        entityManager.createEntity("arenaFrame", [Object.assign(new SwarmArenaFrame(), {top, bottom, left, right, border})]);
    }

    function show(width: number, rows: number, covered: CoveredScreenEdges): void {
        screenSize.x = width;
        screenSize.y = rows;
        cover(covered);
    }

    function cover(covered: CoveredScreenEdges): void {
        world.resources.getOrCreate(ScreenSafeArea).cover(covered);
        world.step();
    }

    function shownAt(entity: Entity, scale = PLAIN_SCALE): Quad {
        const {x, y, width, height} = world.entityManager.getComponent<UiRect>(entity, UiRect)!;
        return [x * scale, y * scale, width * scale, height * scale];
    }

    beforeEach(() => start(PLAIN_SCALE));

    test("the HUD stays inside the border and off the covered edges when the arena fills the screen", () => {
        show(PHONE_WIDTH, PHONE_ROWS, PHONE_COVERED);
        expect(shownAt(hud)).toEqual([NOTCH, BORDER, PHONE_WIDTH - BORDER - NOTCH, PHONE_ROWS - HOME_BAR - BORDER]);
    });

    test("the HUD follows a covered edge that changes while the screen keeps its size", () => {
        show(PHONE_WIDTH, PHONE_ROWS, NO_COVERED_SCREEN_EDGES);
        const uncovered = shownAt(hud), lefts = [uncovered[0]];
        for (const covered of [PHONE_COVERED, {...NO_COVERED_SCREEN_EDGES, right: NOTCH / PHONE_WIDTH}, NO_COVERED_SCREEN_EDGES]) {
            cover(covered);
            lefts.push(shownAt(hud)[0]);
        }
        expect(uncovered).toEqual([BORDER, BORDER, PHONE_WIDTH - BORDER - BORDER, PHONE_ROWS - BORDER - BORDER]);
        expect(lefts).toEqual([BORDER, NOTCH, BORDER, BORDER]);
        expect(shownAt(hud)).toEqual(uncovered);
    });

    test("an edge covered beside the arena leaves the HUD alone, one covered over the arena moves it", () => {
        show(WIDE_WIDTH, ARENA_ROWS, {...NO_COVERED_SCREEN_EDGES, left: NOTCH_BESIDE_ARENA / WIDE_WIDTH, right: NOTCH_OVER_ARENA / WIDE_WIDTH});
        const [left, , width] = shownAt(hud);
        expect([left, left + width]).toEqual([ARENA_MARGIN, WIDE_WIDTH - NOTCH_OVER_ARENA]);
    });

    test("the bars and the border keep covering the whole screen around the arena", () => {
        show(WIDE_WIDTH, PHONE_ROWS, NO_COVERED_SCREEN_EDGES);
        const uncovered = bars.map(bar => shownAt(bar)), left = ARENA_MARGIN, right = WIDE_WIDTH - ARENA_MARGIN;
        expect(uncovered).toEqual([
            [0, 0, WIDE_WIDTH, 0],
            [0, PHONE_ROWS, WIDE_WIDTH, 0],
            [0, 0, left, PHONE_ROWS],
            [right, 0, ARENA_MARGIN, PHONE_ROWS],
            [left - BORDER, 0, ARENA_WIDTH + BORDER + BORDER, PHONE_ROWS],
        ]);
        cover({left: NOTCH / WIDE_WIDTH, top: HOME_BAR / PHONE_ROWS, right: NOTCH_OVER_ARENA / WIDE_WIDTH, bottom: HOME_BAR / PHONE_ROWS});
        expect(bars.map(bar => shownAt(bar))).toEqual(uncovered);
    });

    test("once the run is over the HUD has all of an upright screen that nothing covers, and goes back for the next run", () => {
        const state = world.resources.insert(new SwarmState()), covered = {...NO_COVERED_SCREEN_EDGES, top: NOTCH / TALL_ROWS, bottom: HOME_BAR / TALL_ROWS};
        state.phase = SwarmPhase.Playing;
        show(PHONE_WIDTH, TALL_ROWS, covered);
        const beforeTheEnd = shownAt(hud), barsBefore = bars.map(bar => shownAt(bar));
        state.phase = SwarmPhase.GameOver;
        world.step();
        expect(shownAt(hud)).toEqual([0, NOTCH, PHONE_WIDTH, TALL_ROWS - NOTCH - HOME_BAR]);
        expect(bars.map(bar => shownAt(bar))).toEqual(barsBefore);
        state.phase = SwarmPhase.Playing;
        world.step();
        expect(shownAt(hud)).toEqual(beforeTheEnd);
    });

    test("the end of a run leaves the HUD of a wide screen where it is", () => {
        const state = world.resources.insert(new SwarmState());
        state.phase = SwarmPhase.Playing;
        show(WIDE_WIDTH, PHONE_ROWS, PHONE_COVERED);
        const beforeTheEnd = shownAt(hud);
        state.phase = SwarmPhase.GameOver;
        world.step();
        expect(shownAt(hud)).toEqual(beforeTheEnd);
    });

    test("an enlarged HUD covers the same part of the screen", () => {
        start(DOUBLE_SCALE);
        show(PHONE_WIDTH, TALL_ROWS, PHONE_COVERED);
        expect(shownAt(hud, DOUBLE_SCALE)).toEqual([NOTCH, (TALL_ROWS - ARENA_ROWS) / 2, PHONE_WIDTH - BORDER - NOTCH, ARENA_ROWS]);
    });
});

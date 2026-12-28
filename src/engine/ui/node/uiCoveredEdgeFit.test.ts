import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, componentOf, createUiTestWorld, fixedSize, labelled, rectOf, scaled} from "../../testing/uiTestRig";
import type {Component, Entity, EntityManager, World} from "../../core";
import {NO_COVERED_SCREEN_EDGES} from "../../rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../rendering/coveredScreenEdges";
import {coverScreenEdges} from "../../rendering/screenSafeArea";
import {UiBox} from "./uiBox";
import {fitBetweenCoveredEdges} from "./uiCoveredEdgeFit";
import type {UiColumnSpacing, UiCoveredEdgeFit} from "./uiCoveredEdgeFit";
import {UiLayout} from "./uiLayout";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiOffset} from "./uiOffset";
import {UiTreeIndex} from "./uiTreeIndex";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 16;
const COVERED_TOP = 1;
const COVERED_BOTTOM = 3;
const SAFE_HEIGHT = SCREEN_HEIGHT - COVERED_TOP - COVERED_BOTTOM;
const SAFE_END_Y = SCREEN_HEIGHT - COVERED_BOTTOM;
const TOP_AND_BOTTOM: CoveredScreenEdges = {...NO_COVERED_SCREEN_EDGES, top: COVERED_TOP / SCREEN_HEIGHT, bottom: COVERED_BOTTOM / SCREEN_HEIGHT};
const SIDES: CoveredScreenEdges = {...NO_COVERED_SCREEN_EDGES, left: COVERED_TOP / SCREEN_WIDTH, right: COVERED_TOP / SCREEN_WIDTH};
const PARTS = 4;
const GAPS = PARTS - 1;
const PART_WIDTH = 10;
const SHORT_PART = 2;
const PART = 2.5;
const TALLEST_PART = 4;
const LARGE_TEXT_ROWS = 4;
const BORDER_ROWS = 1;
const FRAME_ROWS = 0.5;
const ROWS_ABOVE_AND_BELOW = 2;
const DIGITS = 5;
const FRAMES_TO_SETTLE = 2;
const LATER_FRAMES = 5;
const ROOMY: UiColumnSpacing = {gap: 1, paddingY: 0.5};
const FIT: UiCoveredEdgeFit = {roomy: ROOMY, tightest: {gap: 0, paddingY: 0}};

describe("fitBetweenCoveredEdges", () => {
    let world: World;
    let entityManager: EntityManager;
    let column: Entity;
    let parts: Entity[];

    function part(height: number, ...components: readonly Component[]): Entity {
        return entityManager.createEntity("part", [fixedSize(PART_WIDTH, height), ...components]);
    }

    function openPopup(partHeight: number, ...components: readonly Component[]): void {
        const popup = entityManager.createEntity("popup", [Object.assign(new UiLayout(), {justify: "center", align: "center"})]);
        column = entityManager.createEntity("column", [new UiLayout(), ...components]);
        parts = Array.from({length: PARTS}, () => part(partHeight));
        attachChildren(entityManager, popup, [column]);
        attachChildren(entityManager, column, parts);
    }

    function settle(fit: UiCoveredEdgeFit = FIT, frames: number = FRAMES_TO_SETTLE): void {
        for (let frame = 0; frame < frames; frame++) {
            fitBetweenCoveredEdges(world, column, fit);
            world.step();
        }
    }

    function spacing(): UiColumnSpacing {
        const {gap, paddingTop, paddingBottom} = componentOf(entityManager, column, UiLayout);
        expect(paddingTop).toBe(paddingBottom);
        return {gap, paddingY: paddingTop};
    }

    function height(): number {
        const [, , , rows] = rectOf(entityManager, column);
        return rows;
    }

    function expectFills(rowsAround: number = 0): void {
        const [, y, , rows] = rectOf(entityManager, column);
        expect(y).toBeCloseTo(COVERED_TOP + rowsAround, DIGITS);
        expect(y + rows).toBeCloseTo(SAFE_END_Y - rowsAround, DIGITS);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiLayoutSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("without a covered top or bottom the column has its roomy spacing, however tall it is", () => {
        openPopup(TALLEST_PART);
        for (const covered of [NO_COVERED_SCREEN_EDGES, SIDES]) {
            coverScreenEdges(world, covered);
            settle();
            expect(spacing()).toEqual(ROOMY);
        }
        expect(height()).toBe(PARTS * TALLEST_PART + GAPS * ROOMY.gap + ROWS_ABOVE_AND_BELOW * ROOMY.paddingY);
    });

    test("a column that fits between the covered edges keeps its roomy spacing", () => {
        openPopup(SHORT_PART);
        coverScreenEdges(world, TOP_AND_BOTTOM);
        settle();
        expect([spacing(), height()]).toEqual([ROOMY, SAFE_HEIGHT]);
    });

    test("the gaps close by just the missing rows, and the padding stays", () => {
        openPopup(PART);
        coverScreenEdges(world, TOP_AND_BOTTOM);
        settle();
        expect(spacing().paddingY).toBe(ROOMY.paddingY);
        expect(spacing().gap).toBeCloseTo((SAFE_HEIGHT - PARTS * PART - ROWS_ABOVE_AND_BELOW * ROOMY.paddingY) / GAPS, DIGITS);
        expectFills();
    });

    test("once the gaps are as tight as they may be, the padding shrinks too, and neither goes below the tightest", () => {
        const tightest = {gap: 0.25, paddingY: -0.5};
        openPopup(PART);
        coverScreenEdges(world, TOP_AND_BOTTOM);
        settle({roomy: {gap: 0.5, paddingY: 1}, tightest});
        expect(spacing()).toEqual({gap: tightest.gap, paddingY: (SAFE_HEIGHT - PARTS * PART - GAPS * tightest.gap) / ROWS_ABOVE_AND_BELOW});
        expectFills();
        openPopup(TALLEST_PART);
        settle({roomy: ROOMY, tightest});
        expect(spacing()).toEqual(tightest);
    });

    test("the border of the column and a frame around it count", () => {
        openPopup(SHORT_PART, Object.assign(new UiBox(), {border: "single"}));
        coverScreenEdges(world, TOP_AND_BOTTOM);
        settle({...FIT, frameRows: FRAME_ROWS});
        expect(spacing()).toEqual({gap: 0, paddingY: (SAFE_HEIGHT - PARTS * SHORT_PART) / ROWS_ABOVE_AND_BELOW - BORDER_ROWS - FRAME_ROWS});
        expectFills(FRAME_ROWS);
    });

    test("a scaled text counts with its drawn height, and parts that are hidden or placed by an offset do not count", () => {
        openPopup(SHORT_PART);
        const large = entityManager.createEntity("large", [labelled("large"), scaled(LARGE_TEXT_ROWS)]), hidden = part(TALLEST_PART), placed = part(TALLEST_PART, new UiOffset());
        attachChildren(entityManager, column, [large, ...parts.slice(1), hidden, placed]);
        entityManager.setEnabledState(hidden, false);
        entityManager.setEnabledState(parts[0], false);
        coverScreenEdges(world, TOP_AND_BOTTOM);
        settle();
        expect(spacing().gap).toBeCloseTo((SAFE_HEIGHT - LARGE_TEXT_ROWS - SHORT_PART * GAPS - ROWS_ABOVE_AND_BELOW * ROOMY.paddingY) / GAPS, DIGITS);
        expectFills();
    });

    test("a settled column is not laid out again, and follows new content and new covered edges in two frames", () => {
        openPopup(PART);
        coverScreenEdges(world, TOP_AND_BOTTOM);
        settle();
        const settled = spacing(), {version} = world.resources.get(UiTreeIndex);
        settle(FIT, LATER_FRAMES);
        expect([spacing(), world.resources.get(UiTreeIndex).version]).toEqual([settled, version]);
        entityManager.setEnabledState(parts[0], false);
        settle();
        expect(spacing()).toEqual(ROOMY);
        entityManager.setEnabledState(parts[0], true);
        settle();
        expect(spacing()).toEqual(settled);
        coverScreenEdges(world, NO_COVERED_SCREEN_EDGES);
        settle();
        expect(spacing()).toEqual(ROOMY);
    });

    test("an entity without a layout is left alone, and a column that is its own root keeps its roomy spacing", () => {
        column = entityManager.createEntity("root", [new UiLayout()]);
        attachChildren(entityManager, column, Array.from({length: PARTS}, () => part(TALLEST_PART)));
        coverScreenEdges(world, TOP_AND_BOTTOM);
        settle();
        expect(spacing()).toEqual(ROOMY);
        const bare = entityManager.createEntity("bare", []);
        fitBetweenCoveredEdges(world, bare, FIT);
        expect(entityManager.hasComponent(bare, UiLayout)).toBe(false);
    });
});

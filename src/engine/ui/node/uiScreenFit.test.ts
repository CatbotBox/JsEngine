import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, labelled, scaled} from "../../testing/uiTestRig";
import {World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {insertRenderBackendMarker} from "../../rendering/renderBackend";
import {DevicePixelRatio} from "../../rendering/devicePixelRatio";
import type {RenderBackendKind} from "../../rendering/renderBackend";
import {ScreenSize} from "../../rendering/screenSize";
import {UiDisplaySettings} from "./uiDisplaySettings";
import {UiLayoutHooks} from "./uiLayoutHooks";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiRect} from "./uiRect";
import {DEFAULT_REFERENCE_COLUMNS, DEFAULT_REFERENCE_ROWS, DEFAULT_UI_SCALE_STEP, fittedUiScale, UiScreenFit} from "./uiScreenFit";
import type {UiScreenFitSizes} from "./uiScreenFit";
import {UiScreenFitSystem} from "./uiScreenFitSystem";
import {UiTreeIndex} from "./uiTreeIndex";

const REFERENCE: UiScreenFitSizes = {
    referenceColumns: DEFAULT_REFERENCE_COLUMNS,
    referenceRows: DEFAULT_REFERENCE_ROWS,
    scaleStep: DEFAULT_UI_SCALE_STEP,
    minLayoutColumns: DEFAULT_REFERENCE_COLUMNS,
    minLayoutRows: DEFAULT_REFERENCE_ROWS,
};
const SMALL_MIN_LAYOUT: UiScreenFitSizes = {...REFERENCE, minLayoutColumns: 40, minLayoutRows: 12};
const UNSCALED = 1;
const HALF = 0.5;
const DOUBLE = 2;
const TRIPLE = 3;
const DOUBLE_SCREEN = {columns: 160, rows: 48};
const LARGER_SCREEN = {columns: 200, rows: 72};
const LARGER_SCREEN_FIT = 2.5;

describe("fittedUiScale", () => {
    test("the scale fills the tighter axis in whole steps times the requested scale, down to 1x or, once the minimum layout no longer fits, below it", () => {
        const fits: readonly (readonly [string, UiScreenFitSizes, number, number, number, number])[] = [
            ["the reference size", REFERENCE, UNSCALED, 80, 24, UNSCALED],
            ["smaller, minimum layout fits", SMALL_MIN_LAYOUT, UNSCALED, 60, 20, UNSCALED],
            ["smaller, minimum layout does not fit", REFERENCE, UNSCALED, 60, 20, 0.75],
            ["between two steps", SMALL_MIN_LAYOUT, UNSCALED, 150, 40, 1.5],
            ["wide and short", SMALL_MIN_LAYOUT, UNSCALED, 400, 50, DOUBLE],
            ["requested larger", SMALL_MIN_LAYOUT, 1.5, 160, 48, TRIPLE],
            ["requested smaller", SMALL_MIN_LAYOUT, HALF, 160, 48, UNSCALED],
            ["capped where the minimum layout fits", REFERENCE, 1.5, 160, 48, DOUBLE],
            ["never below one step", REFERENCE, UNSCALED, 10, 3, DEFAULT_UI_SCALE_STEP],
        ];
        for (const [name, sizes, requested, columns, rows, fitted] of fits) expect([name, fittedUiScale(sizes, requested, columns, rows)]).toEqual([name, fitted]);
    });
});

describe("UiScreenFitSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let screenSize: ScreenSize;

    function rootScales(): number[] {
        world.step();
        return [...world.resources.get(UiTreeIndex).rootScales];
    }

    function label(name: string): Entity {
        return entityManager.createEntity(name, [labelled(name)]);
    }

    function resize(columns: number, rows: number): void {
        screenSize.x = columns;
        screenSize.y = rows;
    }

    function createWorld(backend: RenderBackendKind): void {
        ({world, entityManager, screenSize} = createUiTestWorld([UiLayoutSystem], DOUBLE_SCREEN.columns, DOUBLE_SCREEN.rows));
        insertRenderBackendMarker(world, backend);
        world.getOrCreateSystem(UiScreenFitSystem);
    }

    beforeEach(() => createWorld("pixels"));

    test("with UiScreenFit every root without its own UiScale is laid out at the fitted scale, and fittedScale reports it", () => {
        const fit = world.resources.insert(new UiScreenFit());
        const score = label("score");
        entityManager.createEntity("own", [labelled("own"), scaled(TRIPLE)]);
        expect(rootScales()).toEqual([DOUBLE, TRIPLE]);
        expect(componentOf(entityManager, score, UiRect).width).toBe(DOUBLE_SCREEN.columns / DOUBLE);
        expect(fit.fittedScale).toBe(DOUBLE);
    });

    test("resizing the screen, changing the display scale or a fit field lays the tree out again at the new fit", () => {
        const fit = world.resources.insert(Object.assign(new UiScreenFit(), {minLayoutColumns: SMALL_MIN_LAYOUT.minLayoutColumns, minLayoutRows: SMALL_MIN_LAYOUT.minLayoutRows}));
        label("score");
        expect(rootScales()).toEqual([DOUBLE]);
        resize(LARGER_SCREEN.columns, LARGER_SCREEN.rows);
        expect(rootScales()).toEqual([LARGER_SCREEN_FIT]);
        world.resources.insert(Object.assign(new UiDisplaySettings(), {scale: HALF}));
        expect(rootScales()).toEqual([LARGER_SCREEN_FIT * HALF]);
        fit.referenceColumns = LARGER_SCREEN.columns;
        fit.referenceRows = LARGER_SCREEN.rows;
        expect(rootScales()).toEqual([UNSCALED * HALF]);
        expect(fit.fittedScale).toBe(UNSCALED * HALF);
    });

    test("a screen smaller than the reference is drawn no smaller than the device pixel ratio while the minimum layout fits", () => {
        world.resources.insert(Object.assign(new DevicePixelRatio(), {ratio: DOUBLE}));
        const {width, height} = {width: DEFAULT_REFERENCE_COLUMNS * DOUBLE, height: DEFAULT_REFERENCE_ROWS * DOUBLE};
        resize(width, height);
        world.resources.insert(Object.assign(new UiScreenFit(), {referenceColumns: width, referenceRows: height}));
        label("score");
        expect(rootScales()).toEqual([DOUBLE]);
    });

    test("removing UiScreenFit returns to the display scale", () => {
        world.resources.insert(new UiScreenFit());
        label("score");
        expect(rootScales()).toEqual([DOUBLE]);
        world.resources.remove(UiScreenFit);
        expect(rootScales()).toEqual([UNSCALED]);
    });

    test("the cells backend keeps the display scale and reports no fit", () => {
        createWorld("cells");
        const fit = world.resources.insert(new UiScreenFit());
        label("score");
        expect(rootScales()).toEqual([UNSCALED]);
        expect(fit.fittedScale).toBe(UNSCALED);
    });

    test("destroying the system removes its layout hook", () => {
        world.removeSystem(UiScreenFitSystem);
        expect(world.resources.get(UiLayoutHooks).displayScale).toBeUndefined();
    });
});

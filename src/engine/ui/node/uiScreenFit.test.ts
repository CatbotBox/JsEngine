import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {insertRenderBackendMarker} from "../../rendering/renderBackend";
import type {RenderBackendKind} from "../../rendering/renderBackend";
import {ScreenSize} from "../../rendering/screenSize";
import {UiDisplaySettings} from "./uiDisplaySettings";
import {UiLayoutHooks} from "./uiLayoutHooks";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiRect} from "./uiRect";
import {UiScale} from "./uiScale";
import {DEFAULT_REFERENCE_COLUMNS, DEFAULT_REFERENCE_ROWS, DEFAULT_UI_SCALE_STEP, fittedUiScale, UiScreenFit} from "./uiScreenFit";
import type {UiScreenFitSizes} from "./uiScreenFit";
import {UiScreenFitSystem} from "./uiScreenFitSystem";
import {UiText} from "./uiText";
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
const ONE_AND_A_HALF = 1.5;
const HALF = 0.5;
const DOUBLE = 2;
const TRIPLE = 3;

const REFERENCE_SCREEN = {columns: 80, rows: 24};
const SMALLER_SCREEN = {columns: 60, rows: 20};
const SMALLER_SCREEN_FITTING_SCALE = 0.75;
const BETWEEN_STEPS_SCREEN = {columns: 150, rows: 40};
const BETWEEN_STEPS_FIT = 1.5;
const WIDE_SHORT_SCREEN = {columns: 400, rows: 50};
const WIDE_SHORT_FIT = 2;
const DOUBLE_SCREEN = {columns: 160, rows: 48};
const TINY_SCREEN = {columns: 10, rows: 3};
const LARGER_SCREEN = {columns: 200, rows: 72};
const LARGER_SCREEN_FIT = 2.5;

describe("fittedUiScale", () => {
    test("a screen of exactly the reference size keeps the requested scale", () => {
        expect(fittedUiScale(REFERENCE, UNSCALED, REFERENCE_SCREEN.columns, REFERENCE_SCREEN.rows)).toBe(UNSCALED);
    });

    test("a screen below the reference stays at 1x while the minimum layout fits, and shrinks by whole steps once it does not", () => {
        expect(fittedUiScale(SMALL_MIN_LAYOUT, UNSCALED, SMALLER_SCREEN.columns, SMALLER_SCREEN.rows)).toBe(UNSCALED);
        expect(fittedUiScale(REFERENCE, UNSCALED, SMALLER_SCREEN.columns, SMALLER_SCREEN.rows)).toBe(SMALLER_SCREEN_FITTING_SCALE);
    });

    test("a screen above the reference takes the tighter axis, floored to the scale step", () => {
        expect(fittedUiScale(SMALL_MIN_LAYOUT, UNSCALED, BETWEEN_STEPS_SCREEN.columns, BETWEEN_STEPS_SCREEN.rows)).toBe(BETWEEN_STEPS_FIT);
        expect(fittedUiScale(SMALL_MIN_LAYOUT, UNSCALED, WIDE_SHORT_SCREEN.columns, WIDE_SHORT_SCREEN.rows)).toBe(WIDE_SHORT_FIT);
    });

    test("the requested scale multiplies the fit", () => {
        expect(fittedUiScale(SMALL_MIN_LAYOUT, ONE_AND_A_HALF, DOUBLE_SCREEN.columns, DOUBLE_SCREEN.rows)).toBe(TRIPLE);
        expect(fittedUiScale(SMALL_MIN_LAYOUT, HALF, DOUBLE_SCREEN.columns, DOUBLE_SCREEN.rows)).toBe(UNSCALED);
    });

    test("the scale is capped where the minimum layout still fits, and never drops below one step", () => {
        expect(fittedUiScale(REFERENCE, ONE_AND_A_HALF, DOUBLE_SCREEN.columns, DOUBLE_SCREEN.rows)).toBe(DOUBLE);
        expect(fittedUiScale(REFERENCE, UNSCALED, TINY_SCREEN.columns, TINY_SCREEN.rows)).toBe(DEFAULT_UI_SCALE_STEP);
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

    function widthOf(entity: Entity): number {
        return entityManager.getComponent<UiRect>(entity, UiRect)!.width;
    }

    function label(name: string): Entity {
        return entityManager.createEntity(name, [Object.assign(new UiText(), {text: name})]);
    }

    function resize(columns: number, rows: number): void {
        screenSize.x = columns;
        screenSize.y = rows;
    }

    function createWorld(backend: RenderBackendKind): void {
        world = new World({platform: new MemoryPlatform()});
        insertRenderBackendMarker(world, backend);
        world.getOrCreateSystem(UiLayoutSystem);
        world.getOrCreateSystem(UiScreenFitSystem);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        resize(DOUBLE_SCREEN.columns, DOUBLE_SCREEN.rows);
    }

    beforeEach(() => createWorld("pixels"));

    test("without UiScreenFit the display scale is used as it is", () => {
        label("score");
        expect(rootScales()).toEqual([UNSCALED]);
    });

    test("with UiScreenFit every root without its own UiScale is laid out at the fitted scale, and fittedScale reports it", () => {
        const fit = world.resources.insert(new UiScreenFit());
        const score = label("score");
        entityManager.createEntity("own", [Object.assign(new UiText(), {text: "own"}), Object.assign(new UiScale(), {scale: TRIPLE})]);
        expect(rootScales()).toEqual([DOUBLE, TRIPLE]);
        expect(widthOf(score)).toBe(DOUBLE_SCREEN.columns / DOUBLE);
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

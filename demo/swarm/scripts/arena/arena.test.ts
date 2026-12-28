import {describe, expect, test} from "@jsengine/engine/testing";
import {SmallScreenConfig} from "../../generated/config";
import type {Int} from "@jsengine/engine/scene";
import {FULL_ARENA_SCALE, pixelsPerUnitFittingArena, SwarmArena} from "./arena";

const ARENA_WIDTH_UNITS = 160;
const ARENA_HEIGHT_UNITS = 90;
const SMALL_BELOW_PIXELS_PER_UNIT = 4 as Int;
const MIN_ARENA_FRACTION = 0.75;
const SMALL_UI_SCALE_MULTIPLIER = 2;
const DESKTOP = {widthPx: 1280, heightPx: 800};
const HASHED_PIXELS = {widthPx: 640, heightPx: 384};
const PHONE_BESIDE_CONTROLS = {widthPx: 570, heightPx: 390};
const ZOOMED_PIXELS_PER_UNIT = 4;
const FITTED_PHONE_PIXELS_PER_UNIT = 3;
const PHONE_PIXEL_RATIO = 3;
const ZOOMABLE = true;
const SHARED_ARENA = false;

function arena(): SwarmArena {
    const fitted = new SwarmArena();
    fitted.targetWidthUnits = ARENA_WIDTH_UNITS;
    fitted.targetHeightUnits = ARENA_HEIGHT_UNITS;
    return fitted;
}

function smallScreen(): SmallScreenConfig {
    const config = new SmallScreenConfig();
    config.belowPixelsPerUnit = SMALL_BELOW_PIXELS_PER_UNIT;
    config.minArenaFraction = MIN_ARENA_FRACTION;
    config.uiScaleMultiplier = SMALL_UI_SCALE_MULTIPLIER;
    return config;
}

describe("pixelsPerUnitFittingArena", () => {
    test("a screen that fits the arena at the small screen limit or more fits it whole at full UI scale", () => {
        for (const screen of [DESKTOP, HASHED_PIXELS]) {
            const fitted = arena();
            const pixelsPerUnit = pixelsPerUnitFittingArena(fitted, smallScreen(), ZOOMABLE, screen.widthPx, screen.heightPx);
            expect([pixelsPerUnit, fitted.uiScaleMultiplier]).toEqual([Math.floor(Math.min(screen.widthPx / ARENA_WIDTH_UNITS, screen.heightPx / ARENA_HEIGHT_UNITS)), FULL_ARENA_SCALE]);
        }
    });

    test("a small screen zooms in to show at least the minimum arena fraction and scales the UI up", () => {
        const fitted = arena();
        const pixelsPerUnit = pixelsPerUnitFittingArena(fitted, smallScreen(), ZOOMABLE, PHONE_BESIDE_CONTROLS.widthPx, PHONE_BESIDE_CONTROLS.heightPx)!;
        expect([pixelsPerUnit, fitted.uiScaleMultiplier]).toEqual([ZOOMED_PIXELS_PER_UNIT, SMALL_UI_SCALE_MULTIPLIER]);
        expect(PHONE_BESIDE_CONTROLS.widthPx / pixelsPerUnit >= ARENA_WIDTH_UNITS * MIN_ARENA_FRACTION).toBe(true);
    });

    test("a phone drawn at its device pixels shows as much of the arena as at one pixel per CSS pixel", () => {
        const fitted = arena(), {widthPx, heightPx} = PHONE_BESIDE_CONTROLS;
        const pixelsPerUnit = pixelsPerUnitFittingArena(fitted, smallScreen(), ZOOMABLE, widthPx * PHONE_PIXEL_RATIO, heightPx * PHONE_PIXEL_RATIO, PHONE_PIXEL_RATIO);
        expect([pixelsPerUnit, fitted.uiScaleMultiplier]).toEqual([ZOOMED_PIXELS_PER_UNIT * PHONE_PIXEL_RATIO, SMALL_UI_SCALE_MULTIPLIER]);
    });

    test("a shared arena is never zoomed past, only its UI scales up", () => {
        const fitted = arena();
        const pixelsPerUnit = pixelsPerUnitFittingArena(fitted, smallScreen(), SHARED_ARENA, PHONE_BESIDE_CONTROLS.widthPx, PHONE_BESIDE_CONTROLS.heightPx);
        expect([pixelsPerUnit, fitted.uiScaleMultiplier]).toEqual([FITTED_PHONE_PIXELS_PER_UNIT, SMALL_UI_SCALE_MULTIPLIER]);
    });
});

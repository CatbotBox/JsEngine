import {describe, expect, test} from "@jsengine/engine/testing";
import {SmallScreenConfig} from "../../generated/resources";
import type {Int} from "@jsengine/engine/scene";
import {FULL_ARENA_SCALE, pixelsPerUnitFittingArena, SwarmArena} from "./arena";

const ARENA_WIDTH_UNITS = 160;
const ARENA_HEIGHT_UNITS = 90;
const SMALL_BELOW_PIXELS_PER_UNIT = 4 as Int;
const SMALL_UI_SCALE_MULTIPLIER = 2;
const DESKTOP = {widthPx: 1280, heightPx: 800};
const HASHED_PIXELS = {widthPx: 640, heightPx: 384};
const PHONE_BESIDE_CONTROLS = {widthPx: 570, heightPx: 390};
const FITTED_PHONE_PIXELS_PER_UNIT = 3;
const FITTED_PHONE_DEVICE_PIXELS_PER_UNIT = 10;
const PHONE_PIXEL_RATIO = 3;

function arena(): SwarmArena {
    const fitted = new SwarmArena();
    fitted.targetWidthUnits = ARENA_WIDTH_UNITS;
    fitted.targetHeightUnits = ARENA_HEIGHT_UNITS;
    return fitted;
}

function smallScreen(): SmallScreenConfig {
    const config = new SmallScreenConfig();
    config.belowPixelsPerUnit = SMALL_BELOW_PIXELS_PER_UNIT;
    config.uiScaleMultiplier = SMALL_UI_SCALE_MULTIPLIER;
    return config;
}

describe("pixelsPerUnitFittingArena", () => {
    test("a screen that fits the arena at the small screen limit or more fits it whole at full UI scale", () => {
        for (const screen of [DESKTOP, HASHED_PIXELS]) {
            const fitted = arena();
            const pixelsPerUnit = pixelsPerUnitFittingArena(fitted, smallScreen(), screen.widthPx, screen.heightPx);
            expect([pixelsPerUnit, fitted.uiScaleMultiplier]).toEqual([Math.floor(Math.min(screen.widthPx / ARENA_WIDTH_UNITS, screen.heightPx / ARENA_HEIGHT_UNITS)), FULL_ARENA_SCALE]);
        }
    });

    test("a small screen also fits the arena whole and scales the UI up, at one pixel per CSS pixel and at its device pixels", () => {
        const {widthPx, heightPx} = PHONE_BESIDE_CONTROLS;
        for (const [ratio, expected] of [[1, FITTED_PHONE_PIXELS_PER_UNIT], [PHONE_PIXEL_RATIO, FITTED_PHONE_DEVICE_PIXELS_PER_UNIT]]) {
            const fitted = arena(), pixelsPerUnit = pixelsPerUnitFittingArena(fitted, smallScreen(), widthPx * ratio, heightPx * ratio, ratio)!;
            expect([pixelsPerUnit, fitted.uiScaleMultiplier]).toEqual([expected, SMALL_UI_SCALE_MULTIPLIER]);
            expect(widthPx * ratio / pixelsPerUnit >= ARENA_WIDTH_UNITS).toBe(true);
        }
    });
});

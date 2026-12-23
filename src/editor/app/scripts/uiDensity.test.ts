import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {DevicePixelRatio, insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UiDisplaySettings, UiWorldView} from "@jsengine/engine/ui";
import {editorAppLookOf} from "./editorAppLook";
import {rescaledWorldView, worldViewPixelScaleFor} from "./uiDensity";
import {EditorAppUiDensitySystem} from "./uiDensitySystem";
import {appliedUiScale, applyUiScale} from "./uiScalePreference";

const PREFERENCE = 1.25;
const HIDPI_RATIO = 1.5;
const MOVED_RATIO = 2;
const SLIGHTLY_DENSE_RATIO = 1.25;
const ROUNDED_HIDPI_VIEW_SCALE = 2;
const UNSCALED = 1;
const NO_PROJECT_SCALE = undefined;
const PROJECT_SCALE = 3;

function densityWorld(backend: RenderBackendKind, ratioOrNone: number | undefined): World {
    const world = new World({platform: new MemoryPlatform()});
    insertRenderBackendMarker(world, backend);
    if (ratioOrNone !== undefined) world.resources.insert(Object.assign(new DevicePixelRatio(), {ratio: ratioOrNone}));
    createSystems(world, [EditorAppUiDensitySystem]);
    applyUiScale(world, PREFERENCE);
    world.step();
    return world;
}

function uiScaleOf(world: World): number {
    return world.resources.get(UiDisplaySettings).scale;
}

describe("the window look at the host's device pixel ratio", () => {
    test("on pixels the UI scale is the preference times the look's base times the ratio, follows a ratio change and still reports the preference", () => {
        const world = densityWorld("pixels", HIDPI_RATIO), base = editorAppLookOf(world).baseUiScale;
        expect([uiScaleOf(world), appliedUiScale(world)]).toEqual([PREFERENCE * base * HIDPI_RATIO, PREFERENCE]);
        world.resources.get(DevicePixelRatio).ratio = MOVED_RATIO;
        world.step();
        expect([uiScaleOf(world), appliedUiScale(world)]).toEqual([PREFERENCE * base * MOVED_RATIO, PREFERENCE]);
    });

    test("game and scene views show nested frames at the rounded ratio, as the DOM editor's views do", () => {
        expect(worldViewPixelScaleFor(densityWorld("gpu", HIDPI_RATIO), NO_PROJECT_SCALE)).toBe(ROUNDED_HIDPI_VIEW_SCALE);
        expect(worldViewPixelScaleFor(densityWorld("pixels", SLIGHTLY_DENSE_RATIO), NO_PROJECT_SCALE)).toBe(UNSCALED);
        const view = new UiWorldView();
        expect([rescaledWorldView(view, ROUNDED_HIDPI_VIEW_SCALE), rescaledWorldView(view, ROUNDED_HIDPI_VIEW_SCALE), view.pixelScale]).toEqual([true, false, ROUNDED_HIDPI_VIEW_SCALE]);
    });

    test("a project's own pixel scale beats the display's ratio", () => {
        expect(worldViewPixelScaleFor(densityWorld("gpu", HIDPI_RATIO), PROJECT_SCALE)).toBe(PROJECT_SCALE);
        expect(worldViewPixelScaleFor(densityWorld("gpu", HIDPI_RATIO), UNSCALED)).toBe(UNSCALED);
    });

    test("without a reported ratio, and always on cells, neither the UI scale nor the views follow a ratio", () => {
        for (const world of [densityWorld("pixels", undefined), densityWorld("cells", HIDPI_RATIO)]) {
            expect([uiScaleOf(world), worldViewPixelScaleFor(world, NO_PROJECT_SCALE)]).toEqual([PREFERENCE * editorAppLookOf(world).baseUiScale, UNSCALED]);
        }
    });
});

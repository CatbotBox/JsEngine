import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {BarGlyphCanvas, DEFAULT_BAR_ADVANCE_PER_EM} from "../../testing/barGlyphCanvas";
import {World} from "../../core/world";
import {insertRenderBackendMarker} from "../../rendering/renderBackend";
import type {RenderBackendKind} from "../../rendering/renderBackend";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../rendering/screenUnits";
import {quantisedAdvanceUnits} from "../../rendering/text/canvasFontFace";
import {HostGlyphSource} from "../../rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../rendering/text/pixelFontGlyphSource";
import {UiLayoutHooks, uiTextMetricsOf} from "../node/uiLayoutHooks";
import {COLUMN_METRICS} from "../text/textMetrics";
import {FONT_CARET_UNITS, UiFontTextMetrics} from "./uiFontTextMetrics";
import {UiFontTextPainter} from "./uiFontTextPainter";
import {UiFontTextSettings} from "./uiFontTextSettings";
import {installDefaultUiFontText, installUiFontText, UiFontTextSystem} from "./uiFontTextSystem";
import {TextColor} from "../../rendering/textColor";

const OPTIONS = {family: "Fake Sans", sizeRows: 0.75};
const WINDOW_LOOK_TEXT_PX = 13;
const WINDOW_LOOK_ROW_PX = 18;
const LARGER_SIZE_ROWS = 0.9;
const LETTER_A = "a".codePointAt(0)!;
const WITH_CANVAS = true;
const WITHOUT_CANVAS = false;

function fontWorld(backend: RenderBackendKind | undefined, hasCanvas: boolean): World {
    const world = new World({platform: new MemoryPlatform()});
    if (backend !== undefined) insertRenderBackendMarker(world, backend);
    const canvas = hasCanvas ? new BarGlyphCanvas().create : undefined;
    world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), canvas));
    return world;
}

describe("UiFontTextSystem (installUiFontText)", () => {
    test("installs proportional metrics on the layout hook and a painter resource that the metrics carry", () => {
        const world = fontWorld("pixels", WITH_CANVAS);
        installUiFontText(world, OPTIONS);
        const metrics = uiTextMetricsOf(world);
        expect(metrics instanceof UiFontTextMetrics).toBe(true);
        expect([metrics.painter, metrics.caretUnits]).toEqual([world.resources.get(UiFontTextPainter), FONT_CARET_UNITS]);
        expect(metrics.advanceOf(LETTER_A)).toBe(quantisedAdvanceUnits(DEFAULT_BAR_ADVANCE_PER_EM * OPTIONS.sizeRows * SCREEN_UNIT_HEIGHT_PER_WIDTH));
    });

    test("the default install sets the window look's font, 13 px text in 18 px rows of the DOM stack, and keeps settings a game already inserted", () => {
        const world = fontWorld("pixels", WITH_CANVAS);
        installDefaultUiFontText(world);
        const settings = world.resources.get(UiFontTextSettings);
        expect([settings.family, settings.sizeRows, settings.defaultForeground]).toEqual([`system-ui, "Segoe UI", sans-serif`, WINDOW_LOOK_TEXT_PX / WINDOW_LOOK_ROW_PX, TextColor.DEFAULT]);
        expect(uiTextMetricsOf(world) instanceof UiFontTextMetrics).toBe(true);
        const tuned = fontWorld("gpu", WITH_CANVAS);
        installUiFontText(tuned, OPTIONS);
        installDefaultUiFontText(tuned);
        tuned.step();
        expect([tuned.resources.get(UiFontTextSettings).family, uiTextMetricsOf(tuned).advanceOf(LETTER_A)])
            .toEqual([OPTIONS.family, quantisedAdvanceUnits(DEFAULT_BAR_ADVANCE_PER_EM * OPTIONS.sizeRows * SCREEN_UNIT_HEIGHT_PER_WIDTH)]);
    });

    test("installs nothing without a host canvas or on the cells backend", () => {
        for (const world of [fontWorld("pixels", WITHOUT_CANVAS), fontWorld("cells", WITH_CANVAS)]) {
            installUiFontText(world, OPTIONS);
            world.step();
            expect([uiTextMetricsOf(world), world.resources.tryGet(UiFontTextPainter)]).toEqual([COLUMN_METRICS, undefined]);
        }
    });

    test("a host canvas that arrives after installUiFontText installs the metrics on the next update", () => {
        const world = new World({platform: new MemoryPlatform()});
        insertRenderBackendMarker(world, "pixels");
        installUiFontText(world, OPTIONS);
        expect(uiTextMetricsOf(world)).toBe(COLUMN_METRICS);
        world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
        world.step();
        expect(uiTextMetricsOf(world) instanceof UiFontTextMetrics).toBe(true);
    });

    test("new settings install new metrics, and removing the settings or the system clears the hook and the painter", () => {
        const world = fontWorld("gpu", WITH_CANVAS);
        installUiFontText(world, OPTIONS);
        const first = uiTextMetricsOf(world);
        world.resources.get(UiFontTextSettings).sizeRows = LARGER_SIZE_ROWS;
        world.step();
        const second = uiTextMetricsOf(world);
        expect(second).not.toBe(first);
        expect(second.advanceOf(LETTER_A)).toBeGreaterThan(first.advanceOf(LETTER_A));
        world.resources.remove(UiFontTextSettings);
        world.step();
        expect([world.resources.get(UiLayoutHooks).text, world.resources.tryGet(UiFontTextPainter)]).toEqual([undefined, undefined]);
        installUiFontText(world, OPTIONS);
        world.step();
        expect(uiTextMetricsOf(world) instanceof UiFontTextMetrics).toBe(true);
        world.removeSystem(UiFontTextSystem);
        expect([world.resources.get(UiLayoutHooks).text, world.resources.tryGet(UiFontTextPainter)]).toEqual([undefined, undefined]);
    });
});

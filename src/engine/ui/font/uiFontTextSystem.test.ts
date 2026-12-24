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
import {COLUMN_METRICS, UI_HEADING_FACE} from "../text/textMetrics";
import type {GlyphSource} from "../../rendering/text/glyphSource";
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
const HEADING_FAMILY = "Fake Title";
const HEADING_ADVANCE_PER_EM = 0.9;
const WITH_CANVAS = true;
const WITHOUT_CANVAS = false;

function fontWorld(backend: RenderBackendKind | undefined, hasCanvas: boolean): World {
    const world = new World({platform: new MemoryPlatform()});
    if (backend !== undefined) insertRenderBackendMarker(world, backend);
    const canvas = hasCanvas ? new BarGlyphCanvas().create : undefined;
    world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), canvas));
    return world;
}

class FamilyGlyphs implements GlyphSource {
    public constructor(public readonly family: string) {
    }

    public coverage(): Uint8Array {
        return new Uint8Array(0);
    }

    public withFamily(family: string): FamilyGlyphs {
        return new FamilyGlyphs(family);
    }
}

function advanceAt(advancePerEm: number): number {
    return quantisedAdvanceUnits(advancePerEm * OPTIONS.sizeRows * SCREEN_UNIT_HEIGHT_PER_WIDTH);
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

    test("headings measure with the heading family, and like normal text without one", () => {
        const canvas = new BarGlyphCanvas(new Map(), new Map([[HEADING_FAMILY, HEADING_ADVANCE_PER_EM]]));
        const world = fontWorld("pixels", WITHOUT_CANVAS);
        world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), canvas.create));
        installUiFontText(world, OPTIONS);
        const settings = world.resources.get(UiFontTextSettings), plain = advanceAt(DEFAULT_BAR_ADVANCE_PER_EM);
        const advances = () => [uiTextMetricsOf(world).advanceOf(LETTER_A), uiTextMetricsOf(world).advanceOf(LETTER_A, UI_HEADING_FACE)];
        expect(advances()).toEqual([plain, plain]);
        settings.headingFamily = HEADING_FAMILY;
        world.step();
        expect(advances()).toEqual([plain, advanceAt(HEADING_ADVANCE_PER_EM)]);
        settings.headingFamily = undefined;
        world.step();
        expect(advances()).toEqual([plain, plain]);
    });

    test("a code family gives the host glyph source that family, follows changes, and leaves the host's own source to other worlds", () => {
        const world = fontWorld("pixels", WITHOUT_CANVAS), source = new FamilyGlyphs("host"), host = world.resources.insert(new HostGlyphSource(source, new BarGlyphCanvas().create));
        const shownFamily = () => (host.familySource as FamilyGlyphs | undefined)?.family;
        installUiFontText(world, OPTIONS);
        expect(shownFamily()).toBeUndefined();
        const settings = world.resources.get(UiFontTextSettings);
        for (const family of ["Fake Mono", "Other Mono", undefined, "Fake Mono"]) {
            settings.codeFamily = family;
            world.step();
            expect([shownFamily(), host.source]).toEqual([family, source]);
        }
        world.removeSystem(UiFontTextSystem);
        expect(shownFamily()).toBeUndefined();
    });

    test("reloading the faces measures and draws every family anew", () => {
        const world = fontWorld("pixels", WITHOUT_CANVAS), host = world.resources.insert(new HostGlyphSource(new FamilyGlyphs("host"), new BarGlyphCanvas().create));
        installUiFontText(world, {...OPTIONS, codeFamily: "Fake Mono"});
        const metrics = uiTextMetricsOf(world), glyphs = host.familySource;
        world.step();
        expect([uiTextMetricsOf(world) === metrics, host.familySource === glyphs]).toEqual([true, true]);
        world.tryGetSystem(UiFontTextSystem)!.reloadFaces();
        expect([uiTextMetricsOf(world) === metrics, host.familySource === glyphs, host.familySource !== undefined]).toEqual([false, false, true]);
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

import {describe, expect, test} from "../../testing/harness";
import {BarGlyphCanvas} from "../../testing/barGlyphCanvas";
import {capturedConsole} from "../../testing/consoleCapture";
import {FakeFontScope} from "../../testing/fakeFontScope";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {nextTask} from "../../testing/promises";
import {dataAssetText} from "../../testing/sceneDocuments";
import {World} from "../../core/world";
import {FONT_FILE_ASSET_TYPE_ENTRY} from "../../assets/fontFile";
import {startGame} from "../../project/startGame";
import {insertRenderBackendMarker} from "../../rendering/renderBackend";
import type {RenderBackendKind} from "../../rendering/renderBackend";
import {HostGlyphSource} from "../../rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../rendering/text/pixelFontGlyphSource";
import type {SceneFieldValues} from "../../scene/sceneDocument";
import {UiDisplaySettings} from "../node/uiDisplaySettings";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {FontFaceScope} from "./fontFiles";
import {UiFonts} from "./uiFonts";
import {UI_FONTS_SCHEMA_ENTRY} from "./uiFontsSchema";
import {installUiFonts} from "./uiFontsSystem";
import {DEFAULT_UI_FONT_FAMILY, DEFAULT_UI_FONT_SIZE_ROWS, UiFontTextSettings} from "./uiFontTextSettings";
import {UiFontTextMetrics} from "./uiFontTextMetrics";

const FONTS_PATH = "assets/fonts.asset.json";
const SIZE_ROWS = 0.8;
const FILES = {"fonts/body.woff2": "body", "fonts/body-bold.woff2": "bold body", "fonts/title.ttf": "title", "fonts/mono.otf": "mono"};
const FONTS: SceneFieldValues = {
    text: {
        family: "Body Sans",
        files: [{file: {path: "fonts/body.woff2"}, weight: "400", style: "normal"}, {file: {path: "fonts/body-bold.woff2"}, weight: "700", style: "normal"}],
        fallbackFamilies: ["Segoe UI", "sans-serif"],
    },
    heading: {family: "Title", files: [{file: {path: "fonts/title.ttf"}, weight: "normal", style: "normal"}], fallbackFamilies: []},
    code: {family: "Mono", files: [{file: {path: "fonts/mono.otf"}, weight: "normal", style: "normal"}], fallbackFamilies: []},
    sizeRows: SIZE_ROWS,
};

async function gameWith(fonts: SceneFieldValues, backend: RenderBackendKind, scope?: FontFaceScope, files: Readonly<Record<string, string>> = FILES): Promise<World> {
    const world = new World({platform: new MemoryPlatform({files: {...files, [FONTS_PATH]: dataAssetText("UiFonts", fonts)}})});
    insertRenderBackendMarker(world, backend);
    if (backend !== "cells") world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
    installUiFonts(world, scope);
    await startGame(world, {schemas: [FONT_FILE_ASSET_TYPE_ENTRY, UI_FONTS_SCHEMA_ENTRY], resources: [{type: "UiFonts", path: FONTS_PATH}]});
    return world;
}

describe("the UiFonts asset", () => {
    test("names the text, heading and code faces with their files, fallback families and size", async () => {
        const scope = new FakeFontScope(), world = await gameWith(FONTS, "pixels", scope);
        world.step();
        await nextTask();
        const {family, headingFamily, codeFamily, sizeRows} = world.resources.get(UiFontTextSettings);
        expect([family, headingFamily, codeFamily, sizeRows]).toEqual([`"Body Sans", "Segoe UI", sans-serif, ${DEFAULT_UI_FONT_FAMILY}`, `Title, ${DEFAULT_UI_FONT_FAMILY}`, "Mono, monospace", SIZE_ROWS]);
        expect(world.resources.get(UiDisplaySettings).glyphSource).toBe("host");
        expect(scope.registered.map(font => [font.family, font.text, font.weight])).toEqual([["Body Sans", "body", "400"], ["Body Sans", "bold body", "700"], ["Title", "title", "normal"], ["Mono", "mono", "normal"]]);
    });

    test("faces it leaves out keep the default font, and one without files names an installed font", async () => {
        const scope = new FakeFontScope(), world = await gameWith({heading: {family: "Georgia", files: [], fallbackFamilies: ["serif"]}}, "gpu", scope);
        world.step();
        const {family, headingFamily, codeFamily, sizeRows} = world.resources.get(UiFontTextSettings);
        expect([family, headingFamily, codeFamily, sizeRows]).toEqual([DEFAULT_UI_FONT_FAMILY, `Georgia, serif, ${DEFAULT_UI_FONT_FAMILY}`, undefined, DEFAULT_UI_FONT_SIZE_ROWS]);
        expect([scope.registered, world.resources.tryGet(UiDisplaySettings)]).toEqual([[], undefined]);
    });

    test("text drawn before the files have arrived uses the fallback fonts without naming the others, and is replaced when they arrive", async () => {
        const world = await gameWith(FONTS, "pixels", new FakeFontScope());
        world.step();
        const fallback = uiTextMetricsOf(world), {family, headingFamily, codeFamily} = world.resources.get(UiFontTextSettings);
        expect([fallback instanceof UiFontTextMetrics, family, headingFamily, codeFamily]).toEqual([true, DEFAULT_UI_FONT_FAMILY, undefined, undefined]);
        await nextTask();
        world.step();
        const loaded = uiTextMetricsOf(world);
        expect([loaded instanceof UiFontTextMetrics, loaded === fallback]).toEqual([true, false]);
        world.step();
        expect(uiTextMetricsOf(world)).toBe(loaded);
    });

    test("a terminal has no fonts of its own: the asset is accepted there, does nothing and the terminal's font is used", async () => {
        const world = await gameWith(FONTS, "cells", undefined, {});
        const {errors} = await capturedConsole(async () => {
            world.step();
            await nextTask();
        });
        expect([errors, world.resources.get(UiFonts).text?.family, uiTextMetricsOf(world)]).toEqual([[], "Body Sans", COLUMN_METRICS]);
    });

    test("node and bun have no FontFace: the asset is accepted there, reads no font file and the fallback fonts are used", async () => {
        const world = await gameWith(FONTS, "pixels", undefined, {});
        const {errors} = await capturedConsole(async () => {
            world.step();
            await nextTask();
        });
        expect([errors, uiTextMetricsOf(world) instanceof UiFontTextMetrics]).toEqual([[], true]);
    });

    test("a font file that can't be read is reported and the game goes on with the fallback fonts", async () => {
        const world = await gameWith(FONTS, "pixels", new FakeFontScope(), {});
        const {errors} = await capturedConsole(async () => {
            world.step();
            await nextTask();
        });
        expect(errors.length).toBe(1);
        expect(errors[0].startsWith(`The UI keeps its fallback fonts: Font file "fonts/body.woff2" could not be read`)).toBe(true);
        expect(uiTextMetricsOf(world) instanceof UiFontTextMetrics).toBe(true);
    });

    test("a changed asset applies again, an unchanged one leaves settings a game tunes alone", async () => {
        const scope = new FakeFontScope(), world = await gameWith(FONTS, "pixels", scope), settings = () => world.resources.get(UiFontTextSettings);
        world.step();
        await nextTask();
        settings().sizeRows = 1;
        world.step();
        expect(settings().sizeRows).toBe(1);
        const fonts = world.resources.get(UiFonts);
        fonts.text = fonts.heading;
        world.step();
        await nextTask();
        expect([settings().family, settings().sizeRows]).toEqual([`Title, ${DEFAULT_UI_FONT_FAMILY}`, SIZE_ROWS]);
    });
});

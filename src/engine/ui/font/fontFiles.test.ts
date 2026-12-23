import {describe, expect, test} from "../../testing/harness";
import {BarGlyphCanvas} from "../../testing/barGlyphCanvas";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {failureOf} from "../../testing/promises";
import {World} from "../../core/world";
import {AssetFiles} from "../../project/assetFiles";
import type {ProjectAssetFiles} from "../../project/assetFiles";
import {insertRenderBackendMarker} from "../../rendering/renderBackend";
import {HostGlyphSource} from "../../rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../rendering/text/pixelFontGlyphSource";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {FakeFontScope} from "../../testing/fakeFontScope";
import {loadFontFiles} from "./fontFiles";
import {installUiFontText} from "./uiFontTextSystem";

const BODY_PATH = "fonts/body.woff2";
const TITLE_PATH = "fonts/title.ttf";
const BODY = {family: "Body", path: BODY_PATH};
const BOLD_TITLE = {family: "Title", path: TITLE_PATH, weight: "700", style: "italic"};
const FILES = {[BODY_PATH]: "body bytes", [TITLE_PATH]: "title bytes"};

function worldWithFonts(): World {
    const world = new World({platform: new MemoryPlatform({files: FILES})});
    insertRenderBackendMarker(world, "pixels");
    return world;
}

describe("loadFontFiles", () => {
    test("reads each file and registers it under its family, weight and style", async () => {
        const scope = new FakeFontScope();
        await loadFontFiles(worldWithFonts(), [BODY, BOLD_TITLE], scope);
        expect(scope.registered).toEqual([
            {family: "Body", text: "body bytes", weight: undefined, style: undefined},
            {family: "Title", text: "title bytes", weight: "700", style: "italic"},
        ]);
    });

    test("a page registers in the document's fonts", async () => {
        const scope = new FakeFontScope();
        await loadFontFiles(worldWithFonts(), [BODY], {FontFace: scope.FontFace, document: {fonts: scope.fonts}});
        expect(scope.registered.map(({family}) => family)).toEqual(["Body"]);
    });

    test("a font is registered once in a scope, also when several worlds load it at the same time", async () => {
        const scope = new FakeFontScope();
        await Promise.all([loadFontFiles(worldWithFonts(), [BODY, BODY], scope), loadFontFiles(worldWithFonts(), [BODY], scope)]);
        await loadFontFiles(worldWithFonts(), [BODY], scope);
        expect(scope.registered.length).toBe(1);
        await loadFontFiles(worldWithFonts(), [BODY], new FakeFontScope());
        expect(scope.registered.length).toBe(1);
    });

    test("without FontFace nothing is read and the promise resolves", async () => {
        const world = new World({platform: new MemoryPlatform()});
        await loadFontFiles(world, [BODY], {});
        await loadFontFiles(world, [BODY]);
    });

    test("a file that can't be read or isn't a font names itself, the other files still load, and it can be tried again", async () => {
        const scope = new FakeFontScope(), world = worldWithFonts();
        expect((await failureOf(loadFontFiles(world, [{family: "Gone", path: "fonts/gone.woff2"}, BODY], scope))).startsWith(`Font file "fonts/gone.woff2" could not be read: ENOENT`)).toBe(true);
        expect(scope.registered.map(({family}) => family)).toEqual(["Body"]);
        scope.rejects = true;
        expect((await failureOf(loadFontFiles(world, [BOLD_TITLE], scope))).startsWith(`Font file "${TITLE_PATH}" could not be loaded as the family "Title"`)).toBe(true);
        scope.rejects = false;
        await loadFontFiles(world, [BOLD_TITLE], scope);
        expect(scope.registered.map(({family}) => family)).toEqual(["Body", "Title"]);
    });

    test("files are fetched through the project's asset files before they are read", async () => {
        const world = worldWithFonts(), fetched: string[] = [], scope = new FakeFontScope();
        const files: ProjectAssetFiles = {
            list: () => [],
            ensureLoaded: async paths => {
                fetched.push(...paths);
            },
            loadFetchingAsNeeded: async load => load(),
        };
        world.resources.insert(new AssetFiles(files));
        await loadFontFiles(world, [BODY, BOLD_TITLE], scope);
        expect(fetched).toEqual([BODY_PATH, TITLE_PATH]);
    });

    test("text measured before the files arrived is measured again when they have", async () => {
        const world = worldWithFonts();
        world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
        installUiFontText(world, {family: "Body", sizeRows: 1});
        const fallback = uiTextMetricsOf(world);
        await loadFontFiles(world, [BODY], new FakeFontScope());
        expect([uiTextMetricsOf(world) === fallback, uiTextMetricsOf(world).painter === fallback.painter]).toEqual([false, false]);
    });
});

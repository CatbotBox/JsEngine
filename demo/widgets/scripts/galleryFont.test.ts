import {BarGlyphCanvas, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import {HostGlyphSource, PixelFontGlyphSource} from "@jsengine/engine/rendering/text";
import {COLUMN_METRICS, uiTextMetricsOf} from "@jsengine/engine/ui";
import {UiFontTextMetrics} from "@jsengine/engine/ui/font";
import {GalleryFontSystem, UI_FONT_ON, UI_FONT_PARAMETER} from "./galleryFont";

const UI_FONT_OFF = "0";

function galleryWorld(parametersOrNone: LaunchParameters | undefined): World {
    const world = new World({platform: new MemoryPlatform()});
    insertRenderBackendMarker(world, "pixels");
    world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
    if (parametersOrNone !== undefined) world.resources.insert(parametersOrNone);
    createSystems(world, [GalleryFontSystem]);
    world.step();
    return world;
}

describe("the gallery's font text opt-in (?uiFont=1)", () => {
    test("the page query flag installs proportional text; without it, or set to anything else, the gallery keeps column text", () => {
        expect(uiTextMetricsOf(galleryWorld(LaunchParameters.fromQuery(`?backend=pixels&${UI_FONT_PARAMETER}=${UI_FONT_ON}`))) instanceof UiFontTextMetrics).toBe(true);
        expect(uiTextMetricsOf(galleryWorld(LaunchParameters.fromQuery(`?${UI_FONT_PARAMETER}=${UI_FONT_OFF}`)))).toBe(COLUMN_METRICS);
        expect(uiTextMetricsOf(galleryWorld(LaunchParameters.fromQuery("?backend=pixels")))).toBe(COLUMN_METRICS);
        expect(uiTextMetricsOf(galleryWorld(undefined))).toBe(COLUMN_METRICS);
    });
});

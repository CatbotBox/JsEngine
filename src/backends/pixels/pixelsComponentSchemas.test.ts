import {describe, expect, test} from "../../engine/testing/harness";
import {engineRegistry} from "../../engine/testing/engineRegistry";
import {Color} from "../../engine/rendering/color";
import {savedAndLoaded} from "../../engine/testing/worldRoundTrip";
import {PixelRenderSettings} from "./pixelRenderSettings";
import {registerPixelsComponentSchemas} from "./pixelsComponentSchemas";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";
import {MeshPixelPassSettings} from "./3d/meshPixelPassSettings";

describe("pixels component schemas", () => {
    test("the pixels settings round-trip at non-default values; workerCount and framebufferPixelsPerRasterPixel are not saved", () => {
        const registry = engineRegistry();
        registerPixelsComponentSchemas(registry);
        const render = Object.assign(new PixelRenderSettings(), {backgroundColor: Color.hex("#203040"), pixelsPerScreenUnitX: 4, fitWidthUnits: 80, fitHeightUnits: 48, fitAreaSquareUnits: 3600});
        const sprites = Object.assign(new SpritePixelPassSettings(), {maxDepthFade: 20});
        const meshes = Object.assign(new MeshPixelPassSettings(), {maxDepthFade: 30, supersampleX: 3, threadTriangleThreshold: 512, lodTrianglesPerPixel: 0.5});
        const {saved, loaded: {resources}} = savedAndLoaded(registry, world => {
            for (const settings of [render, sprites, Object.assign(new MeshPixelPassSettings(), meshes, {workerCount: 2, framebufferPixelsPerRasterPixel: 3})]) world.resources.insert(settings);
        });
        expect([saved.entities, Object.keys(saved.resources!).sort()]).toEqual([[], ["MeshPixelPassSettings", "PixelRenderSettings", "SpritePixelPassSettings"]]);
        expect(saved.resources!.PixelRenderSettings).toEqual({backgroundColor: "#203040", pixelsPerScreenUnitX: 4, fitWidthUnits: 80, fitHeightUnits: 48, fitAreaSquareUnits: 3600});
        expect([{...resources.get(PixelRenderSettings)}, {...resources.get(SpritePixelPassSettings)}, {...resources.get(MeshPixelPassSettings)}]).toEqual([{...render}, {...sprites}, {...meshes}]);
    });
});

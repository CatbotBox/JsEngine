import {describe, expect, test} from "../../../engine/testing/harness";
import {LOWER_LEFT_RGB, showFacingPicture, UPPER_LEFT_RGB, UPPER_RIGHT_RGB} from "../../../engine/testing/facingPictureScene";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {PARTICLE_MESH_SYSTEMS, PARTICLE_SYSTEMS} from "../../../engine/particles";
import {Color} from "../../../engine/rendering/color";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {createUnitCubeMesh} from "../../../engine/rendering/3d/meshAssetType";
import {MeshRenderSettings} from "../../../engine/rendering/3d/meshRenderSettings";
import {MeshRenderStats} from "../../../engine/rendering/3d/meshRenderStats";
import {RenderMesh} from "../../../engine/rendering/3d/renderMesh";
import {RasterWorkerPool} from "../../../engine/rendering/3d/software";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {PixelRenderSystemGroup} from "../pixelRenderSystemGroup";
import {rgbAt} from "../testing/pixelFrames";
import {PixelScene} from "../testing/pixelScene";
import {MeshPixelPassSettings} from "./meshPixelPassSettings";
import {MeshPixelPassSystem, PIXELS_MESH_PASSES} from "./meshPixelPassSystem";

const SIZE = {widthPx: 64, heightPx: 48};
const CUBE_RGB = Color.hex("#996633");
const CUBE_TRIANGLES = 12;
const CORNER_PX = 5;
const INSIDE_THE_CUBE = 0, AHEAD_OF_THE_CAMERA = 4;

describe("MeshPixelPassSettings", () => {
    test("a raster pixel covers the smallest whole block that keeps the subsamples within the worker pool's buffers, or the whole number of pixels asked for", () => {
        const settings = new MeshPixelPassSettings(), blockAt = (widthPx: number, heightPx: number) => settings.resolvedFramebufferPixelsPerRasterPixel(widthPx, heightPx);
        expect([blockAt(640, 384), blockAt(1920, 1080), blockAt(0, 0)]).toEqual([1, 3, 1]);
        expect(1920 / 3 * 1080 / 3 * 4).toBeLessThan(RasterWorkerPool.MAX_CELLS + 1);
        settings.framebufferPixelsPerRasterPixel = 2.9;
        expect(blockAt(1920, 1080)).toBe(2);
        settings.framebufferPixelsPerRasterPixel = 0;
        expect(blockAt(1920, 1080)).toBe(1);
    });

    test("rasterizes without half blocks or colour quantization, 2x2 supersampled by default, with textures from the mesh settings", () => {
        const settingsAfter = (fields: Partial<MeshPixelPassSettings>, textures: boolean) => {
            const settings = Object.assign(new MeshPixelPassSettings(), fields), meshes = Object.assign(new MeshRenderSettings(), {textures});
            const config = settings.toRasterizerConfig(new MemoryPlatform({hardwareConcurrency: 4}), meshes);
            return [config.halfBlock, config.colorQuantMask, config.supersampleX, config.supersampleY, config.workerCount, config.textures];
        };
        expect(settingsAfter({}, true)).toEqual([false, Color.hex("#ffffff"), 2, 2, 3, true]);
        expect(settingsAfter({supersampleY: 4}, false)).toEqual([false, Color.hex("#ffffff"), 2, 4, 3, false]);
    });
});

function cubeScene(cubeZ: number): PixelScene {
    const scene = new PixelScene({size: SIZE, passes: PIXELS_MESH_PASSES}), em = scene.entityManager;
    em.addComponent(scene.camera, new FieldOfView());
    em.createEntity("cube", [new RenderMesh(createUnitCubeMesh(), CUBE_RGB), new LocalToWorld(), new LocalPosition(0, 0, cubeZ)]);
    return scene;
}

function centreRgb(scene: PixelScene): Color {
    return rgbAt(scene.settle(), SIZE.widthPx / 2, SIZE.heightPx / 2);
}

describe("MeshPixelPassSystem", () => {
    test("draws the unit cube once its settings exist, and culls every face seen from inside, so its faces wind outwards", () => {
        const scene = cubeScene(AHEAD_OF_THE_CAMERA), stats = scene.world.resources.get(MeshRenderStats);
        expect([centreRgb(scene), stats.trianglesDrawn]).toEqual([0, 0]);
        scene.world.resources.insert(new MeshPixelPassSettings());
        expect([centreRgb(scene), stats.trianglesDrawn, stats.rasterWorkers]).toEqual([CUBE_RGB, CUBE_TRIANGLES, 0]);
        const around = cubeScene(INSIDE_THE_CUBE);
        around.world.resources.insert(new MeshPixelPassSettings());
        expect(centreRgb(around)).toBe(0);
    });

    test("a particle's picture stands upright and faces a camera that looks sideways, without its transparent pixels", () => {
        const scene = new PixelScene({size: SIZE, passes: PIXELS_MESH_PASSES, systems: [...PARTICLE_SYSTEMS, ...PARTICLE_MESH_SYSTEMS]});
        scene.world.resources.insert(new MeshPixelPassSettings());
        showFacingPicture(scene.world, scene.camera);
        const frame = scene.settle(), [left, right] = [-CORNER_PX, CORNER_PX].map(x => [-CORNER_PX, CORNER_PX].map(y => rgbAt(frame, SIZE.widthPx / 2 + x, SIZE.heightPx / 2 + y)));
        expect([left, right]).toEqual([[UPPER_LEFT_RGB, LOWER_LEFT_RGB], [UPPER_RIGHT_RGB, 0]]);
    });

    test("a pass that stops running keeps its last stats until its group walks its passes again, even within the same frame, then reads zero", () => {
        const scene = cubeScene(AHEAD_OF_THE_CAMERA), {world} = scene;
        world.resources.insert(new MeshPixelPassSettings());
        scene.settle();
        const stats = world.resources.get(MeshRenderStats), pass = world.tryGetSystem(MeshPixelPassSystem)!;
        const counts = () => [stats.trianglesDrawn, Array.from(stats.lodLevelCounts).reduce((sum, count) => sum + count, 0)];
        pass.enabled = false;
        expect(counts()).toEqual([CUBE_TRIANGLES, 1]);
        world.step();
        expect(counts()).toEqual([0, 0]);
        pass.enabled = true;
        world.step();
        expect(counts()).toEqual([CUBE_TRIANGLES, 1]);
        pass.enabled = false;
        world.tryGetSystem(PixelRenderSystemGroup)!.update();
        expect(counts()).toEqual([0, 0]);
    });
});

import {describeStillMeshScenes} from "../../../engine/rendering/3d/testing/stillMeshScenes";
import {PixelRenderSystemGroup} from "../pixelRenderSystemGroup";
import {PIXELS_STANDARD_PASSES} from "../pixelsStandardPasses";
import {PixelScene} from "../testing/pixelScene";
import {MeshPixelPassSettings} from "./meshPixelPassSettings";

describeStillMeshScenes("a still 3D world on pixels", () => {
    const scene = new PixelScene({size: {widthPx: 64, heightPx: 48}, passes: PIXELS_STANDARD_PASSES}), {world, camera} = scene;
    return {world, camera, passSettings: world.resources.insert(new MeshPixelPassSettings()), walks: world.tryGetSystem(PixelRenderSystemGroup)!, picture: () => scene.frame()};
}, [
    {name: "a raster pixel covers more pixels", apply: ({passSettings}) => Object.assign(passSettings, {framebufferPixelsPerRasterPixel: 2})},
    {name: "the pass settings are replaced", apply: ({world}) => world.resources.insert(Object.assign(new MeshPixelPassSettings(), {supersampleY: 1}))},
]);

import {describeHostedStillMeshScenes} from "../../../engine/rendering/3d/testing/hostedStillMeshScenes";
import {MeshPixelPassSettings} from "../3d/meshPixelPassSettings";
import {PIXELS_STANDARD_PASSES} from "../pixelsStandardPasses";
import {drawHostedPixels} from "./hostedPicturePixelPresenter";

describeHostedStillMeshScenes("a still 3D world drawn as pixels in a view", {
    passSettings: () => new MeshPixelPassSettings(),
    draw: (child, frames) => drawHostedPixels(child, frames, PIXELS_STANDARD_PASSES),
});

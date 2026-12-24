import {describeHostedStillMeshScenes} from "../../../engine/rendering/3d/testing/hostedStillMeshScenes";
import {MeshCellPassSettings} from "../3d/meshCellPassSettings";
import {CELLS_STANDARD_PASSES} from "../cellsStandardPasses";
import {createPaintedCanvas} from "../testing/paintedCanvas";
import {drawHostedCells} from "./hostedPictureCellPresenter";

describeHostedStillMeshScenes("a still 3D world drawn as text in a view", {
    passSettings: () => new MeshCellPassSettings(),
    draw: (child, frames) => drawHostedCells(child, frames, CELLS_STANDARD_PASSES, createPaintedCanvas),
});

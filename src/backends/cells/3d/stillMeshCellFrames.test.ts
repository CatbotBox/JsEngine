import {Color} from "../../../engine/rendering/color";
import {describeStillMeshScenes} from "../../../engine/rendering/3d/testing/stillMeshScenes";
import {CellAspectRatio} from "../cellAspectRatio";
import {CellKind} from "../cellFrame";
import type {CellFrame} from "../cellFrame";
import {CellRenderSystemGroup} from "../cellRenderSystemGroup";
import {CELLS_STANDARD_PASSES} from "../cellsStandardPasses";
import {CellScene} from "../testing/cellScene";
import {MeshCellPassSettings} from "./meshCellPassSettings";

function visibleCells({kind, glyph, foreground, background, rgb, rgbTop}: CellFrame): readonly number[][] {
    return Array.from(kind, (cellKind, cell) => {
        if (cellKind === CellKind.Background) return [cellKind];
        return cellKind === CellKind.Text ? [cellKind, glyph[cell], foreground[cell], background[cell]] : [cellKind, rgb[cell], cellKind === CellKind.RgbSplit ? rgbTop[cell] : rgb[cell]];
    });
}

describeStillMeshScenes("a still 3D world on cells", () => {
    const scene = new CellScene(40, 20, [], CELLS_STANDARD_PASSES), {world, camera} = scene;
    return {world, camera, passSettings: world.resources.insert(new MeshCellPassSettings()), walks: world.tryGetSystem(CellRenderSystemGroup)!, picture: () => visibleCells(scene.frame())};
}, [
    {name: "the cells get another shape", apply: ({world, camera}) => world.entityManager.addComponent(camera, Object.assign(new CellAspectRatio(), {value: 1}))},
    {name: "the backdrop of half covered cells changes", apply: ({passSettings}) => Object.assign(passSettings, {backgroundColor: Color.hex("#204080")})},
    {name: "the pass settings are replaced", apply: ({world}) => world.resources.insert(Object.assign(new MeshCellPassSettings(), {halfBlockCells: false}))},
]);

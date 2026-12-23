import {describe, expect, test} from "../../../engine/testing/harness";
import {createUnitCubeMesh} from "../../../engine/rendering/3d/meshAssetType";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {RenderMesh} from "../../../engine/rendering/3d/renderMesh";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {CellAspectRatio} from "../cellAspectRatio";
import {CellKind} from "../cellFrame";
import {CellScene} from "../testing/cellScene";
import {MeshCellPassSettings} from "./meshCellPassSettings";
import {CELLS_MESH_PASSES} from "./meshCellPassSystem";

const COLUMNS = 40;

function drawnColumnsAndRows(heightPerWidthOrDefault?: number): number[] {
    const scene = new CellScene(COLUMNS, 40, [], CELLS_MESH_PASSES);
    scene.world.resources.insert(Object.assign(new MeshCellPassSettings(), {halfBlockCells: false, supersampleX: 1, supersampleY: 1}));
    scene.entityManager.addComponent(scene.camera, new FieldOfView());
    if (heightPerWidthOrDefault !== undefined) scene.entityManager.addComponent(scene.camera, Object.assign(new CellAspectRatio(), {value: heightPerWidthOrDefault}));
    scene.entityManager.createEntity("cube", [new RenderMesh(createUnitCubeMesh(), 0x996633), new LocalToWorld(), new LocalPosition(0, 0, 4)]);
    const cells = [...scene.settle().kind.entries()].filter(([, kind]) => kind !== CellKind.Background).map(([cell]) => cell);
    return [new Set(cells.map(cell => cell % COLUMNS)).size, new Set(cells.map(cell => Math.floor(cell / COLUMNS))).size];
}

describe("MeshCellPassSystem", () => {
    test("draws a cube as wide as tall in cells twice as tall as wide, or as the camera's CellAspectRatio says", () => {
        expect([drawnColumnsAndRows(), drawnColumnsAndRows(1), drawnColumnsAndRows(4)]).toEqual([[20, 10], [10, 10], [40, 10]]);
    });
});

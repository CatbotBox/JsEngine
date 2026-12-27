import {describe, expect, test} from "../../../engine/testing/harness";
import {PARTICLE_MESH_SYSTEMS, PARTICLE_SYSTEMS} from "../../../engine/particles";
import {Color} from "../../../engine/rendering/color";
import {createUnitCubeMesh} from "../../../engine/rendering/3d/meshAssetType";
import {FieldOfView} from "../../../engine/rendering/3d/fieldOfView";
import {RenderMesh} from "../../../engine/rendering/3d/renderMesh";
import {LOWER_LEFT_RGB, showFacingPicture, UPPER_LEFT_RGB, UPPER_RIGHT_RGB} from "../../../engine/testing/facingPictureScene";
import {LocalPosition, LocalToWorld} from "../../../engine/translation";
import {CellAspectRatio} from "../cellAspectRatio";
import {CellKind} from "../cellFrame";
import {CellScene} from "../testing/cellScene";
import {MeshCellPassSettings} from "./meshCellPassSettings";
import {CELLS_MESH_PASSES} from "./meshCellPassSystem";

const COLUMNS = 40;
const CORNER_COLUMNS = 4;
const CORNER_ROWS = 2;

function drawnColumnsAndRows(heightPerWidthOrDefault?: number): number[] {
    const scene = new CellScene(COLUMNS, 40, [], CELLS_MESH_PASSES);
    scene.world.resources.insert(Object.assign(new MeshCellPassSettings(), {halfBlockCells: false, supersampleX: 1, supersampleY: 1}));
    scene.entityManager.addComponent(scene.camera, new FieldOfView());
    if (heightPerWidthOrDefault !== undefined) scene.entityManager.addComponent(scene.camera, Object.assign(new CellAspectRatio(), {value: heightPerWidthOrDefault}));
    scene.entityManager.createEntity("cube", [new RenderMesh(createUnitCubeMesh(), Color.hex("#996633")), new LocalToWorld(), new LocalPosition(0, 0, 4)]);
    const cells = [...scene.settle().kind.entries()].filter(([, kind]) => kind !== CellKind.Background).map(([cell]) => cell);
    return [new Set(cells.map(cell => cell % COLUMNS)).size, new Set(cells.map(cell => Math.floor(cell / COLUMNS))).size];
}

describe("MeshCellPassSystem", () => {
    test("draws a cube as wide as tall in cells twice as tall as wide, or as the camera's CellAspectRatio says", () => {
        expect([drawnColumnsAndRows(), drawnColumnsAndRows(1), drawnColumnsAndRows(4)]).toEqual([[20, 10], [10, 10], [40, 10]]);
    });

    test("a particle's picture stands upright and faces a camera that looks sideways, without its transparent pixels", () => {
        const scene = new CellScene(COLUMNS, 20, [...PARTICLE_SYSTEMS, ...PARTICLE_MESH_SYSTEMS], CELLS_MESH_PASSES), settings = Object.assign(new MeshCellPassSettings(), {halfBlockCells: false, supersampleX: 1, supersampleY: 1});
        scene.world.resources.insert(settings);
        showFacingPicture(scene.world, scene.camera);
        const frame = scene.settle(), cellNear = (x: number, y: number) => (frame.height / 2 + y) * COLUMNS + COLUMNS / 2 + x;
        const [left, right] = [-CORNER_COLUMNS, CORNER_COLUMNS].map(x => [-CORNER_ROWS, CORNER_ROWS].map(y => cellNear(x, y)));
        expect([frame.rgb[left[0]], frame.rgb[right[0]], frame.rgb[left[1]]]).toEqual([UPPER_LEFT_RGB, UPPER_RIGHT_RGB, LOWER_LEFT_RGB].map(rgb => rgb & settings.colorQuantMask));
        expect(frame.kind[right[1]]).toBe(CellKind.Background);
    });
});

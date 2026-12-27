import {Vec} from "../../../engine/math/types/vec";
import {Color} from "../../../engine/rendering/color";
import {Material} from "../../../engine/rendering/3d/material";
import {Mesh} from "../../../engine/rendering/3d/mesh";
import {MeshBuilder} from "../../../engine/rendering/3d/meshBuilder";

export const LOD_GRID_CELLS = [32, 16, 8, 2];
const GRID_HALF_SIZE = 1;

export function quad(material: Material = new Material("flat", Color.hex("#336699"))): Mesh {
    const builder = new MeshBuilder();
    builder.vertices.push(Vec.alloc3(-1, -1, 0), Vec.alloc3(1, -1, 0), Vec.alloc3(1, 1, 0), Vec.alloc3(-1, 1, 0));
    builder.uvs.push(Vec.alloc2(0, 0), Vec.alloc2(1, 0), Vec.alloc2(1, 1), Vec.alloc2(0, 1));
    builder.triangles.push(Vec.alloc3(0, 2, 1), Vec.alloc3(0, 3, 2));
    builder.materials.push(material);
    builder.vertexMaterial.push(0, 0, 0, 0);
    builder.generateNormals();
    return new Mesh(builder);
}

function grid(cellsPerSide: number, material: Material): Mesh {
    const builder = new MeshBuilder();
    const step = GRID_HALF_SIZE * 2 / cellsPerSide;
    const row = cellsPerSide + 1;
    for (let y = 0; y <= cellsPerSide; y++) {
        for (let x = 0; x <= cellsPerSide; x++) {
            builder.vertices.push(Vec.alloc3(x * step - GRID_HALF_SIZE, y * step - GRID_HALF_SIZE, 0));
            builder.uvs.push(Vec.alloc2(x / cellsPerSide, y / cellsPerSide));
        }
    }
    for (let y = 0; y < cellsPerSide; y++) {
        for (let x = 0; x < cellsPerSide; x++) {
            const corner = y * row + x;
            builder.triangles.push(Vec.alloc3(corner, corner + row + 1, corner + 1), Vec.alloc3(corner, corner + row, corner + row + 1));
        }
    }
    builder.materials.push(material);
    builder.generateNormals();
    return new Mesh(builder);
}

export function meshWithLods(): Mesh {
    const material = new Material("grid", Color.hex("#669933"));
    const [finest, ...coarser] = LOD_GRID_CELLS.map(cells => grid(cells, material));
    finest.attachLods(coarser);
    return finest;
}

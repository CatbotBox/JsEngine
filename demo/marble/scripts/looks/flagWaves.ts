import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {Mesh} from "@jsengine/engine/rendering/3d";

const FLOATS = 3;
const DEPTH = 2;
const WAVES_PER_UNIT = 1.15;
const SWAY_PER_UNIT = 0.13;
const FACING = 1;

export function wavedCloth(cloth: Mesh, phase: number): Mesh {
    const data = Float32Array.from(cloth.data.raw), normalsFrom = cloth.vertCount * FLOATS;
    for (let vertex = 0; vertex < cloth.vertCount; vertex++) {
        const at = vertex * FLOATS, along = Math.abs(data[at]), turn = FULL_TURN_RAD * (WAVES_PER_UNIT * along - phase);
        const slope = -SWAY_PER_UNIT * (Math.sin(turn) + along * FULL_TURN_RAD * WAVES_PER_UNIT * Math.cos(turn));
        const side = Math.sign(data[normalsFrom + at + DEPTH]), length = Math.hypot(slope, FACING);
        data[at + DEPTH] = SWAY_PER_UNIT * along * Math.sin(turn);
        data[normalsFrom + at] = -side * slope / length;
        data[normalsFrom + at + DEPTH] = side / length;
    }
    return new Mesh({data, vertCount: cloth.vertCount, triangleCount: cloth.triangleCount, materials: cloth.materials, vertexMaterial: cloth.vertexMaterial});
}

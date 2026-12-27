import {Resource} from "../../core/resource";
import type {Color} from "../color";
import type {ReadonlyVec16} from "../../math/types/vec";
import type {Mesh} from "./mesh";

const FIRST_VERSION = 0;

export type CrowdMeshVisitor = (mesh: Mesh, color: Color, matrices: Float32Array, row: number) => void;

export class MeshCrowd extends Resource {
    public version = FIRST_VERSION;
    declare public visit: (cameraMatrix: ReadonlyVec16, visitor: CrowdMeshVisitor) => void;
}

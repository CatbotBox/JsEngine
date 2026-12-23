import {Resource} from "../../core/resource";
import type {Mesh} from "./mesh";

export type CrowdMeshVisitor = (mesh: Mesh, color: number, matrices: Float32Array, row: number) => void;

export class MeshCrowd extends Resource {
    declare public visit: (visitor: CrowdMeshVisitor) => void;
}

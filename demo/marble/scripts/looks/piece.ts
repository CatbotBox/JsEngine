import type {Entity, World} from "@jsengine/engine/core";
import type {RenderMesh} from "@jsengine/engine/rendering/3d";
import type {MarbleConfig, PieceLookMeshes, PieceLooks} from "../../generated/resources";
import {PartAssembler} from "./partAssembler";
import type {Point} from "./partAssembler";
import type {SizedMeshes} from "./partLayouts";

export interface Piece {
    readonly world: World;
    readonly config: MarbleConfig;
    readonly looks: PieceLooks;
    readonly meshes: PieceLookMeshes;
    readonly sized: SizedMeshes;
    readonly entity: Entity;
    readonly mesh: RenderMesh;
    readonly at: Point;
    readonly scale: Point;
    readonly turnRad: number;
}

export type Dress = (piece: Piece) => void;

export function wearSized(piece: Piece, name: string, assemble: (assembler: PartAssembler) => PartAssembler): void {
    piece.mesh.mesh = piece.sized.of(name, piece.scale, () => assemble(new PartAssembler(piece.scale)));
}

export function raised([x, y, z]: Point, units: number): Point {
    return [x, y + units, z];
}

export function ahead([x, y, z]: Point, turnRad: number, forwardUnits: number, rightUnits: number = 0): Point {
    const sin = Math.sin(turnRad), cos = Math.cos(turnRad);
    return [x + sin * forwardUnits + cos * rightUnits, y, z + cos * forwardUnits - sin * rightUnits];
}

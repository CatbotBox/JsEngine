import type {Mesh} from "@jsengine/engine/rendering/3d";
import {PartAssembler} from "./partAssembler";
import type {Placement, Point} from "./partAssembler";
import type {PieceLookMeshes} from "../../generated/resources";

export const QUARTER_TURN_RAD = Math.PI / 2;
export const CORNER_PLATE_UNITS = 0.16;
const HALF_TURN_RAD = Math.PI;
const EDGE_FROM = 0.5;
const FULL_SPAN = 2;
const ONE_MODULE = 1;

export interface Modules {
    readonly count: number;
    readonly pitchUnits: number;
}

export function modulesAlong(lengthUnits: number, pitchUnits: number): Modules {
    const count = Math.max(ONE_MODULE, Math.round(lengthUnits / pitchUnits));
    return {count, pitchUnits: lengthUnits / count};
}

export function edgeBars(halfX: number, halfZ: number, y: number, insetUnits: number): readonly Placement[] {
    const alongX: Point = [FULL_SPAN * (halfX - insetUnits), 1, 1], alongZ: Point = [FULL_SPAN * (halfZ - insetUnits), 1, 1];
    return [
        {at: [0, y, halfZ], stretch: alongX},
        {at: [0, y, -halfZ], stretch: alongX, turnRad: HALF_TURN_RAD},
        {at: [halfX, y, 0], stretch: alongZ, turnRad: QUARTER_TURN_RAD},
        {at: [-halfX, y, 0], stretch: alongZ, turnRad: -QUARTER_TURN_RAD},
    ];
}

export function cornerPlates(halfX: number, halfZ: number, y: number): readonly Placement[] {
    return [
        {at: [halfX, y, halfZ]},
        {at: [halfX, y, -halfZ], turnRad: QUARTER_TURN_RAD},
        {at: [-halfX, y, -halfZ], turnRad: HALF_TURN_RAD},
        {at: [-halfX, y, halfZ], turnRad: -QUARTER_TURN_RAD},
    ];
}

export function edgeModules(halfX: number, halfZ: number, y: number, insetUnits: number, pitchUnits: number): readonly Placement[] {
    return edgeBars(halfX, halfZ, y, insetUnits).flatMap(({at, stretch, turnRad = 0}) => {
        const {count, pitchUnits: step} = modulesAlong(stretch![0], pitchUnits);
        return Array.from({length: count}, (_, index): Placement => {
            const along = (index + EDGE_FROM) * step - stretch![0] / FULL_SPAN;
            return {at: [at[0] + along * Math.cos(turnRad), at[1], at[2] - along * Math.sin(turnRad)], stretch: [step, 1, 1], turnRad};
        });
    });
}

export function framed(meshes: PieceLookMeshes, halfX: number, halfZ: number, assembler: PartAssembler = new PartAssembler()): PartAssembler {
    return assembler.add(meshes.trimBar, ...edgeBars(halfX, halfZ, 0, CORNER_PLATE_UNITS)).add(meshes.trimCorner, ...cornerPlates(halfX, halfZ, 0));
}

export class SizedMeshes {
    private readonly built = new Map<string, Mesh>();

    public of(name: string, sizes: Point, build: () => PartAssembler): Mesh {
        const key = `${name} ${sizes.join(" ")}`, known = this.built.get(key) ?? build().build();
        this.built.set(key, known);
        return known;
    }
}

import type {FloorTexturing} from "./floorTexturing";
import type {Footprint} from "./footprints";
import type {RampBox} from "./rampFaces";
import type {HostPlacement} from "./worldMeshBuilder";

export const FloorKind = {
    Plain: "Floor",
    Ice: "Ice",
    Sand: "Sand",
} as const;

export type FloorKind = typeof FloorKind[keyof typeof FloorKind];

export const FLOOR_KINDS: ReadonlySet<string> = new Set(Object.values(FloorKind));

export interface BoardBox extends Footprint {
    readonly topUnits: number;
    readonly bottomUnits: number;
}

export interface FloorBox extends BoardBox {
    readonly kind: FloorKind;
}

export interface BoardPlan {
    readonly walls: readonly BoardBox[];
    readonly floors: readonly FloorBox[];
    readonly ramps: readonly RampBox[];
    readonly otherGround: readonly BoardBox[];
    readonly texturing: FloorTexturing;
}

export interface BoardHosts {
    readonly walls: HostPlacement;
    readonly floors: ReadonlyMap<FloorKind, HostPlacement>;
}

export const SAME_HEIGHT_UNITS = 0.01;

export function sameHeight(a: number, b: number): boolean {
    return Math.abs(a - b) < SAME_HEIGHT_UNITS;
}

export function heightGroups<Box extends BoardBox>(boxes: readonly Box[]): readonly (readonly Box[])[] {
    const groups: Box[][] = [];
    for (const box of boxes) {
        const group = groups.find(([first]) =>
            sameHeight(first.topUnits, box.topUnits) && sameHeight(first.bottomUnits, box.bottomUnits));
        if (group === undefined) groups.push([box]);
        else group.push(box);
    }
    return groups;
}

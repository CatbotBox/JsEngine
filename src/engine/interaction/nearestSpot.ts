import {ANY_TOOL, NO_TOOL} from "./interactionSpot";

export const DepthUse = {
    Ignored: 0,
    Counted: 1,
} as const;

export type DepthUse = typeof DepthUse[keyof typeof DepthUse];

export interface Seeker {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly tool: string;
    readonly depth: DepthUse;
}

export interface SpotPlace {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly tool: string;
    readonly exceptTool: string;
    readonly reachUnits: number;
}

export interface NearestSpots<Spot> {
    readonly fitting: Spot | undefined;
    readonly forOtherTool: Spot | undefined;
}

interface Found<Spot> {
    readonly spot: Spot;
    readonly squaredDistance: number;
}

function comesBefore(spot: SpotPlace, squaredDistance: number, found: Found<SpotPlace>): boolean {
    if (squaredDistance !== found.squaredDistance) return squaredDistance < found.squaredDistance;
    const other = found.spot;
    if (spot.x !== other.x) return spot.x < other.x;
    return spot.y !== other.y ? spot.y < other.y : spot.z < other.z;
}

export function nearestSpots<Spot extends SpotPlace>(spots: readonly Spot[], {x, y, z, tool, depth}: Seeker, allows: (spot: Spot) => boolean): NearestSpots<Spot> {
    let fitting: Found<Spot> | undefined, forOtherTool: Found<Spot> | undefined;
    for (const spot of spots) {
        const squaredDistance = (spot.x - x) ** 2 + (spot.y - y) ** 2 + depth * (spot.z - z) ** 2;
        if (squaredDistance > spot.reachUnits ** 2 || (spot.exceptTool !== NO_TOOL && spot.exceptTool === tool)) continue;
        const fits = spot.tool === ANY_TOOL || spot.tool === tool, best = fits ? fitting : forOtherTool;
        if ((best !== undefined && !comesBefore(spot, squaredDistance, best)) || !allows(spot)) continue;
        if (fits) fitting = {spot, squaredDistance};
        else forOtherTool = {spot, squaredDistance};
    }
    return {fitting: fitting?.spot, forOtherTool: forOtherTool?.spot};
}

export interface PathPoint {
    readonly x: number;
    readonly y: number;
}

export interface Waypoint {
    x: number;
    y: number;
    behindCorner?: PathPoint;
    endsPath?: boolean;
}

export function setWaypoint(waypoint: Waypoint, x: number, y: number, behindCorner?: PathPoint): void {
    waypoint.x = x;
    waypoint.y = y;
    waypoint.behindCorner = behindCorner;
    waypoint.endsPath = false;
}

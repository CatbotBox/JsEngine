import type {PlacedSpot} from "../workSpots";

const KEEPS_AWAY_UNITS = 1;

export interface WalkingBot {
    readonly x: number;
    readonly y: number;
    readonly bodyRadiusUnits: number;
    readonly obstacles: readonly PlacedSpot[];
}

export function pastObstacles<Push extends {readonly x: number, readonly y: number}>(view: WalkingBot, push: Push): Push {
    const blocking = view.obstacles.find(({x, y, coreUnits}) => Math.hypot(x - view.x, y - view.y) < coreUnits + view.bodyRadiusUnits + KEEPS_AWAY_UNITS && (x - view.x) * push.x + (y - view.y) * push.y > 0);
    if (blocking === undefined) return push;
    const awayX = view.x - blocking.x, awayY = view.y - blocking.y, distance = Math.hypot(awayX, awayY), side = awayX * push.y - awayY * push.x >= 0 ? 1 : -1;
    return {...push, x: -awayY / distance * side, y: awayX / distance * side};
}

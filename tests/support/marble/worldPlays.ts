import type {MarbleDriver, Waypoint} from "./driver";

export interface WorldPlay {
    readonly toCheckpoint: (driver: MarbleDriver) => boolean;
    readonly offTheEdge: readonly Waypoint[];
    readonly fromCheckpoint: (driver: MarbleDriver) => boolean;
    readonly forGems: (driver: MarbleDriver) => boolean;
}

export function playThrough({toCheckpoint, fromCheckpoint}: WorldPlay): (driver: MarbleDriver) => boolean {
    return driver => toCheckpoint(driver) && fromCheckpoint(driver);
}

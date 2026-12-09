import type {MarbleDriver, Waypoint} from "./driver";

const BOARDING_UNITS = 0.3;

export const LANES_GAP_EDGE_Z = -0.9;
const LANES_ACROSS_GAP_Z = 1.9;
const LANES_LANDING_Z = 2.6;
const LANES_PLATFORM = "platform";

export const LANES_INTO_THE_LEFT_RAIL: readonly Waypoint[] = [[2, -4.5], [-7, -4.5]];
export const LANES_TO_GAP: readonly Waypoint[] = [[3, -4.5], [3, -2], [-1, -2], [-1, LANES_GAP_EDGE_Z]];
export const LANES_TO_CHECKPOINT: readonly Waypoint[] = [[4.6, 2.3]];
export const LANES_INTO_HOLE: readonly Waypoint[] = [[4.6, 4.4], [0, 4.2]];
export const LANES_ALONG_THE_LEDGE: readonly Waypoint[] = [[4.6, 4.7], [1.5, 5.25], [-1.5, 5.25], [-4.4, 4.7]];

export function crossOnPlatform(driver: MarbleDriver, name: string, waitZ: number, landingZ: number, acrossZ: number): boolean {
    const boarded = driver.steerUntil(() => driver.marble().x, () => waitZ, () => Math.abs(driver.platform(name).x - driver.marble().x) < BOARDING_UNITS);
    return boarded && driver.steerUntil(() => driver.platform(name).x, () => landingZ, () => driver.marble().z > acrossZ);
}

export function rideLanesPlatform(driver: MarbleDriver): boolean {
    return crossOnPlatform(driver, LANES_PLATFORM, LANES_GAP_EDGE_Z, LANES_LANDING_Z, LANES_ACROSS_GAP_Z);
}

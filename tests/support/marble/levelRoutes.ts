import type {MarbleDriver, Waypoint} from "./driver";

const BOARDING_UNITS = 0.3;
const FERRY_END_UNITS = 0.05;

export const LANES_GAP_EDGE_Z = -0.9;
const LANES_ACROSS_GAP_Z = 1.9;
const LANES_LANDING_Z = 2.6;
const LANES_PLATFORM = "platform";

export const FIRST_ROLL_ROUTE: readonly Waypoint[] = [[4.2, -4.0], [4.2, -0.5], [0.8, -0.2], [-1.5, -0.2], [-4.2, 0.5], [-4.2, 3.6], [4.4, 4.0]];

export const LANES_INTO_THE_LEFT_RAIL: readonly Waypoint[] = [[2, -4.5], [-7, -4.5]];
export const LANES_TO_GAP: readonly Waypoint[] = [[3, -4.5], [3, -2], [-1, -2], [-1, LANES_GAP_EDGE_Z]];
export const LANES_TO_CHECKPOINT: readonly Waypoint[] = [[4.6, 2.3]];
export const LANES_INTO_HOLE: readonly Waypoint[] = [[4.6, 4.4], [0, 4.2]];
export const LANES_ALONG_THE_LEDGE: readonly Waypoint[] = [[4.6, 4.7], [1.5, 5.25], [-1.5, 5.25], [-4.4, 4.7]];

export const LABYRINTH_TO_MIDDLE_CHECKPOINT: readonly Waypoint[] = [[-2.1, -4.7], [-0.7, -3.6], [2.0, -3.5], [4.2, -3.4], [4.2, -0.7]];
export const LABYRINTH_INTO_HOLE: readonly Waypoint[] = [[1.4, 0]];
export const LABYRINTH_TO_TOP_CHECKPOINT: readonly Waypoint[] = [[2.8, -1.3], [1.4, -1.3], [0, -0.7], [-1.4, 0.1], [-3.6, 0.1], [-4.2, 1.6], [-4.2, 2.45]];
export const LABYRINTH_TO_GOAL: readonly Waypoint[] = [[-1.4, 2.2], [2.1, 2.2], [2.1, 4.3], [4.6, 4.7]];

const FERRY_ACROSS_DOCK: Waypoint = [-4.2, -3.0];
const FERRIES_TO_DOCK: readonly Waypoint[] = [[-4.2, -4.6], FERRY_ACROSS_DOCK];
const FERRY_ACROSS = "ferryAcross";
const FERRY_ACROSS_DOCKED_Z = -1.6;
const FERRY_ACROSS_LANDED_Z = 1.2;
const FERRY_ACROSS_LANDING: Waypoint = [-4.2, 2.8];
const FERRY_ACROSS_OFF_Z = 2.3;
const FERRY_SIDEWAYS_DOCK: Waypoint = [-2.6, 4.4];
const FERRIES_TO_SIDEWAYS_DOCK: readonly Waypoint[] = [[-4.0, 3.2], FERRY_SIDEWAYS_DOCK];
const FERRY_SIDEWAYS = "ferrySideways";
const FERRY_SIDEWAYS_DOCKED_X = -1.2;
const FERRY_SIDEWAYS_LANDED_X = 1.2;
const FERRY_SIDEWAYS_LANDING: Waypoint = [2.8, 4.4];
const FERRY_SIDEWAYS_OFF_X = 2.4;
const FERRIES_OVER_THE_BRIDGE: readonly Waypoint[] = [[4.2, 4.4], [4.2, 3.2], [4.2, 1.6], [4.2, 0]];

export const SUMMIT_TO_PLATFORM: readonly Waypoint[] = [[-1.9, -4.9], [-0.3, -3.4], [1.3, -3.4], [2.4, -3.0]];
const SUMMIT_PLATFORM = "platform";
const SUMMIT_LANDING_Z = -0.2;
const SUMMIT_ACROSS_GAP_Z = -0.4;
export const SUMMIT_UP_THE_RAMP: readonly Waypoint[] = [[0, 0.4], [0, 1.0], [0, 4.6]];
export const SUMMIT_OFF_THE_WALKWAY: readonly Waypoint[] = [[-2.8, 4.5], [-2.8, 3.0]];
export const SUMMIT_ALONG_THE_WALKWAY: readonly Waypoint[] = [[-1.4, 4.5], [-4.6, 4.5], [-4.8, 4.8]];

export function crossOnPlatform(driver: MarbleDriver, name: string, waitZ: number, landingZ: number, acrossZ: number): boolean {
    const boarded = driver.steerUntil(() => driver.marble().x, () => waitZ, () => Math.abs(driver.platform(name).x - driver.marble().x) < BOARDING_UNITS);
    return boarded && driver.steerUntil(() => driver.platform(name).x, () => landingZ, () => driver.marble().z > acrossZ);
}

export function rideLanesPlatform(driver: MarbleDriver): boolean {
    return crossOnPlatform(driver, LANES_PLATFORM, LANES_GAP_EDGE_Z, LANES_LANDING_Z, LANES_ACROSS_GAP_Z);
}

function rideFerryAcross(driver: MarbleDriver): boolean {
    const docked = () => driver.platform(FERRY_ACROSS).z <= FERRY_ACROSS_DOCKED_Z + FERRY_END_UNITS;
    const landed = () => driver.platform(FERRY_ACROSS).z >= FERRY_ACROSS_LANDED_Z - FERRY_END_UNITS;
    return driver.steerUntil(() => FERRY_ACROSS_DOCK[0], () => FERRY_ACROSS_DOCK[1], docked)
        && driver.rideUntil(FERRY_ACROSS, landed)
        && driver.steerUntil(() => FERRY_ACROSS_LANDING[0], () => FERRY_ACROSS_LANDING[1], () => driver.marble().z > FERRY_ACROSS_OFF_Z);
}

function rideFerrySideways(driver: MarbleDriver): boolean {
    const docked = () => driver.platform(FERRY_SIDEWAYS).x <= FERRY_SIDEWAYS_DOCKED_X + FERRY_END_UNITS;
    const landed = () => driver.platform(FERRY_SIDEWAYS).x >= FERRY_SIDEWAYS_LANDED_X - FERRY_END_UNITS;
    return driver.steerUntil(() => FERRY_SIDEWAYS_DOCK[0], () => FERRY_SIDEWAYS_DOCK[1], docked)
        && driver.rideUntil(FERRY_SIDEWAYS, landed)
        && driver.steerUntil(() => FERRY_SIDEWAYS_LANDING[0], () => FERRY_SIDEWAYS_LANDING[1], () => driver.marble().x > FERRY_SIDEWAYS_OFF_X);
}

export function playFirstRoll(driver: MarbleDriver): boolean {
    return driver.follow(FIRST_ROLL_ROUTE, () => driver.won);
}

export function playLanes(driver: MarbleDriver): boolean {
    return driver.follow(LANES_TO_GAP) && rideLanesPlatform(driver) && driver.follow(LANES_TO_CHECKPOINT) && driver.follow(LANES_ALONG_THE_LEDGE, () => driver.won);
}

export function playLabyrinthToMiddleCheckpoint(driver: MarbleDriver): boolean {
    return driver.follow(LABYRINTH_TO_MIDDLE_CHECKPOINT);
}

export function playLabyrinthFromMiddleCheckpoint(driver: MarbleDriver): boolean {
    return driver.follow(LABYRINTH_TO_TOP_CHECKPOINT) && driver.follow(LABYRINTH_TO_GOAL, () => driver.won);
}

export function playFerries(driver: MarbleDriver): boolean {
    return driver.follow(FERRIES_TO_DOCK) && rideFerryAcross(driver) && driver.follow(FERRIES_TO_SIDEWAYS_DOCK) && rideFerrySideways(driver)
        && driver.follow(FERRIES_OVER_THE_BRIDGE, () => driver.won);
}

export function playSummitToRamp(driver: MarbleDriver): boolean {
    return driver.follow(SUMMIT_TO_PLATFORM) && crossOnPlatform(driver, SUMMIT_PLATFORM, driver.marble().z, SUMMIT_LANDING_Z, SUMMIT_ACROSS_GAP_Z);
}

export function playSummitToPlateau(driver: MarbleDriver): boolean {
    return playSummitToRamp(driver) && driver.follow(SUMMIT_UP_THE_RAMP);
}

export function playSummitFromPlateau(driver: MarbleDriver): boolean {
    return driver.follow(SUMMIT_ALONG_THE_WALKWAY, () => driver.won);
}

import type {MarbleDriver, MarbleSample, Waypoint} from "./driver";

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

const FIRST_ROLL_CORNER_GEM: Waypoint = [4.7, -4.8];
const FIRST_ROLL_TO_THE_NOOK: readonly Waypoint[] = [[4.2, -0.5], [0.8, -0.2], [-1.3, 0.2]];
const FIRST_ROLL_NOOK_GEM: Waypoint = [-1.3, 1.2];
const FIRST_ROLL_TO_THE_FAR_CORNER: readonly Waypoint[] = [[-2.6, 0.4], [-4.2, 0.5], [-4.2, 3.6]];
const FIRST_ROLL_FAR_CORNER_GEM: Waypoint = [-4.9, 4.7];
const FIRST_ROLL_TO_GOAL: readonly Waypoint[] = [[-3.0, 4.0], [4.4, 4.0]];

export function playFirstRollForGems(driver: MarbleDriver): boolean {
    return driver.follow(FIRST_ROLL_ROUTE.slice(0, 1)) && collectGemAt(driver, FIRST_ROLL_CORNER_GEM) && driver.follow(FIRST_ROLL_TO_THE_NOOK)
        && collectGemAt(driver, FIRST_ROLL_NOOK_GEM) && driver.follow(FIRST_ROLL_TO_THE_FAR_CORNER) && collectGemAt(driver, FIRST_ROLL_FAR_CORNER_GEM)
        && driver.follow(FIRST_ROLL_TO_GOAL, () => driver.won);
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

export const BUMPER_ALLEY_SOUTH_LANE: readonly Waypoint[] = [[-3.0, -4.9], [0.0, -4.8], [1.0, -4.2], [2.8, -3.6], [4.3, -3.4], [4.3, -0.9]];
export const BUMPER_ALLEY_MIDDLE_LANE: readonly Waypoint[] = [[3.4, -1.6], [1.5, -1.6], [-0.2, -0.4], [-1.4, -0.5], [-3.0, -1.2], [-4.3, -0.6], [-4.3, 2.8]];
export const BUMPER_ALLEY_NORTH_LANE: readonly Waypoint[] = [[-3.0, 4.6], [-0.4, 4.6], [0.0, 3.6], [1.6, 3.2], [2.6, 2.4], [4.2, 2.8], [4.4, 4.4]];

export function playBumperAlley(driver: MarbleDriver): boolean {
    return driver.follow(BUMPER_ALLEY_SOUTH_LANE) && driver.follow(BUMPER_ALLEY_MIDDLE_LANE) && driver.follow(BUMPER_ALLEY_NORTH_LANE, () => driver.won);
}

const BUMPER_ALLEY_TO_POCKET_GEM: readonly Waypoint[] = [[-4.4, -3.4], [-3.4, -3.35], [-3.4, -4.6]];
const BUMPER_ALLEY_TO_CORNER_GEM: readonly Waypoint[] = [[4.6, 0.4]];
const BUMPER_ALLEY_UNDER_LEDGE_GEM: readonly Waypoint[] = [[-3.0, 4.6], [-0.4, 4.6], [0.0, 3.6], [1.3, 3.5]];
const BUMPER_ALLEY_LEDGE_GEM: Waypoint = [1.3, 4.15];
const BUMPER_ALLEY_FROM_LEDGE_GEM: readonly Waypoint[] = [[1.3, 3.4], [2.6, 2.4], [4.2, 2.8], [4.4, 4.4]];

export interface BoostRide {
    readonly lineUp: readonly Waypoint[];
    readonly aim: Waypoint;
    readonly landed: (marble: MarbleSample) => boolean;
}

export function rideBoost(driver: MarbleDriver, ride: BoostRide): boolean {
    const [x, z] = ride.aim;
    return driver.follow(ride.lineUp) && driver.steerUntil(() => x, () => z, () => ride.landed(driver.marble()));
}

function rideBoostToGoal(driver: MarbleDriver, lineUp: readonly Waypoint[], aim: Waypoint): boolean {
    return rideBoost(driver, {lineUp, aim, landed: () => driver.won});
}

const SLIPSTREAM_EAST_ISLAND_REACHED_Z = 0.5;
const SLIPSTREAM_WEST_ISLAND_REACHED_X = -0.5;
const SLIPSTREAM_NORTH_ISLAND_REACHED_Z = 4.3;
export const SLIPSTREAM_TO_EAST: BoostRide = {lineUp: [[-2.0, -5.0], [4.8, -5.0], [4.8, -4.6]], aim: [4.8, 1.4], landed: marble => marble.z > SLIPSTREAM_EAST_ISLAND_REACHED_Z};
const SLIPSTREAM_TO_WEST: BoostRide = {lineUp: [[4.6, 1.4], [4.7, -0.1]], aim: [-1.5, -0.1], landed: marble => marble.x < SLIPSTREAM_WEST_ISLAND_REACHED_X};
const SLIPSTREAM_TO_NORTH: BoostRide = {lineUp: [[-4.4, -0.4]], aim: [-4.4, 5.0], landed: marble => marble.z > SLIPSTREAM_NORTH_ISLAND_REACHED_Z};
const SLIPSTREAM_TO_GOAL_LINE_UP: readonly Waypoint[] = [[-3.0, 4.8]];
const SLIPSTREAM_GOAL: Waypoint = [4.4, 4.4];

export function playSlipstream(driver: MarbleDriver): boolean {
    return rideBoost(driver, SLIPSTREAM_TO_EAST) && rideBoost(driver, SLIPSTREAM_TO_WEST) && rideBoost(driver, SLIPSTREAM_TO_NORTH)
        && rideBoostToGoal(driver, SLIPSTREAM_TO_GOAL_LINE_UP, SLIPSTREAM_GOAL);
}

const SLIPSTREAM_GAP_CORNER_GEM: Waypoint = [-5.0, -3.4];
const SLIPSTREAM_EAST_CORNER_GEM: Waypoint = [2.9, 1.8];
const SLIPSTREAM_TO_WEST_PAST_THE_CORNER: BoostRide = {...SLIPSTREAM_TO_WEST, lineUp: [[4.6, 1.4], [3.6, 1.6]]};
const SLIPSTREAM_TO_WEST_FROM_THE_CORNER: BoostRide = {...SLIPSTREAM_TO_WEST, lineUp: [[4.7, 1.0], [4.7, -0.1]]};
const SLIPSTREAM_OVER_THE_GAP_GEM: BoostRide = {lineUp: [[-3.75, -0.4]], aim: [-3.75, 5.0], landed: marble => marble.z > SLIPSTREAM_NORTH_ISLAND_REACHED_Z};

export function playSlipstreamForGems(driver: MarbleDriver): boolean {
    return collectGemAt(driver, SLIPSTREAM_GAP_CORNER_GEM) && rideBoost(driver, SLIPSTREAM_TO_EAST) && driver.follow(SLIPSTREAM_TO_WEST_PAST_THE_CORNER.lineUp)
        && collectGemAt(driver, SLIPSTREAM_EAST_CORNER_GEM) && rideBoost(driver, SLIPSTREAM_TO_WEST_FROM_THE_CORNER)
        && rideBoost(driver, SLIPSTREAM_OVER_THE_GAP_GEM) && rideBoostToGoal(driver, SLIPSTREAM_TO_GOAL_LINE_UP, SLIPSTREAM_GOAL);
}

export function collectGemAt(driver: MarbleDriver, [x, z]: Waypoint): boolean {
    const gemsBefore = driver.state.gems;
    return driver.steerUntil(() => x, () => z, () => driver.state.gems > gemsBefore);
}

export function playBumperAlleyForGems(driver: MarbleDriver): boolean {
    return driver.follow(BUMPER_ALLEY_TO_POCKET_GEM) && driver.follow(BUMPER_ALLEY_SOUTH_LANE) && driver.follow(BUMPER_ALLEY_TO_CORNER_GEM)
        && driver.follow(BUMPER_ALLEY_MIDDLE_LANE) && driver.follow(BUMPER_ALLEY_UNDER_LEDGE_GEM) && collectGemAt(driver, BUMPER_ALLEY_LEDGE_GEM)
        && driver.follow(BUMPER_ALLEY_FROM_LEDGE_GEM, () => driver.won);
}

const GRAND_TOUR_SOUTH_LANE: readonly Waypoint[] = [[-3.6, -3.8], [-1.8, -3.9], [-0.9, -4.6]];
const GRAND_TOUR_SOUTH_EAST_REACHED_X = 4.2;
const GRAND_TOUR_NORTH_REACHED_X = 1.0;
const GRAND_TOUR_TO_SOUTH_EAST: BoostRide = {lineUp: [[-0.5, -4.85]], aim: [5.0, -4.6], landed: marble => marble.x > GRAND_TOUR_SOUTH_EAST_REACHED_X};
const GRAND_TOUR_FERRY = "ferry";
const GRAND_TOUR_FERRY_DOCKED_Z = -0.2;
const GRAND_TOUR_FERRY_LANDED_Z = 0.8;
const GRAND_TOUR_FERRY_DOCK: readonly Waypoint[] = [[4.9, -2.2], [4.8, -1.4]];
const GRAND_TOUR_FERRY_LANDING: Waypoint = [4.7, 2.6];
const GRAND_TOUR_FERRY_OFF_Z = 2.0;
const GRAND_TOUR_FERRY_AWAY_Z = 0.3;
const GRAND_TOUR_FERRY_CENTRE: Waypoint = [0, 0];
const GRAND_TOUR_FERRY_WEST_EDGE: Waypoint = [-0.55, 0];
const GRAND_TOUR_TO_NORTH: BoostRide = {lineUp: [[5.2, 3.4]], aim: [-4.0, 5.0], landed: marble => marble.x < GRAND_TOUR_NORTH_REACHED_X};
const GRAND_TOUR_DOWN_THE_WEST: readonly Waypoint[] = [[-4.0, 4.6], [-4.0, 1.2], [-5.1, 0.8]];
const GRAND_TOUR_TO_GOAL_LINE_UP: readonly Waypoint[] = [[-5.1, -0.6]];
const GRAND_TOUR_GOAL: Waypoint = [2.0, -0.6];

function rideGrandTourFerry(driver: MarbleDriver, onFerry: Waypoint): boolean {
    const away = () => driver.platform(GRAND_TOUR_FERRY).z >= GRAND_TOUR_FERRY_AWAY_Z;
    const docked = () => driver.platform(GRAND_TOUR_FERRY).z <= GRAND_TOUR_FERRY_DOCKED_Z + FERRY_END_UNITS;
    const landed = () => driver.platform(GRAND_TOUR_FERRY).z >= GRAND_TOUR_FERRY_LANDED_Z - FERRY_END_UNITS;
    const [dockX, dockZ] = GRAND_TOUR_FERRY_DOCK[GRAND_TOUR_FERRY_DOCK.length - 1], [landingX, landingZ] = GRAND_TOUR_FERRY_LANDING;
    return driver.follow(GRAND_TOUR_FERRY_DOCK) && driver.steerUntil(() => dockX, () => dockZ, away) && driver.steerUntil(() => dockX, () => dockZ, docked)
        && driver.rideOffsetUntil(GRAND_TOUR_FERRY, onFerry, landed)
        && driver.steerUntil(() => landingX, () => landingZ, () => driver.marble().z > GRAND_TOUR_FERRY_OFF_Z);
}

export function playGrandTour(driver: MarbleDriver): boolean {
    return driver.follow(GRAND_TOUR_SOUTH_LANE) && rideBoost(driver, GRAND_TOUR_TO_SOUTH_EAST) && rideGrandTourFerry(driver, GRAND_TOUR_FERRY_CENTRE)
        && rideBoost(driver, GRAND_TOUR_TO_NORTH) && driver.follow(GRAND_TOUR_DOWN_THE_WEST) && rideBoostToGoal(driver, GRAND_TOUR_TO_GOAL_LINE_UP, GRAND_TOUR_GOAL);
}

const GRAND_TOUR_TO_WEST_CORNER_GEM: readonly Waypoint[] = [[-5.15, -0.6]];
const GRAND_TOUR_WEST_CORNER_GEM: Waypoint = [-5.15, -2.4];
const GRAND_TOUR_GEMS = 3;
const GRAND_TOUR_ALONG_THE_CENTRE_EDGE: BoostRide = {lineUp: [[-5.15, 0.15]], aim: [2.0, 0.15], landed: () => false};
const GRAND_TOUR_GOAL_PAD: Waypoint = [0.6, -1.2];

export function playGrandTourForGems(driver: MarbleDriver): boolean {
    const [goalX, goalZ] = GRAND_TOUR_GOAL_PAD;
    return driver.follow(GRAND_TOUR_SOUTH_LANE) && rideBoost(driver, GRAND_TOUR_TO_SOUTH_EAST) && rideGrandTourFerry(driver, GRAND_TOUR_FERRY_WEST_EDGE)
        && rideBoost(driver, GRAND_TOUR_TO_NORTH) && driver.follow(GRAND_TOUR_DOWN_THE_WEST) && driver.follow(GRAND_TOUR_TO_WEST_CORNER_GEM)
        && collectGemAt(driver, GRAND_TOUR_WEST_CORNER_GEM) && rideBoost(driver, {...GRAND_TOUR_ALONG_THE_CENTRE_EDGE, landed: () => driver.state.gems === GRAND_TOUR_GEMS})
        && driver.steerUntil(() => goalX, () => goalZ, () => driver.won);
}

export type LevelPlay = (driver: MarbleDriver) => boolean;

export const PLAYS_BY_LEVEL: readonly LevelPlay[] = [
    playFirstRoll,
    playLanes,
    driver => playLabyrinthToMiddleCheckpoint(driver) && playLabyrinthFromMiddleCheckpoint(driver),
    playFerries,
    driver => playSummitToPlateau(driver) && playSummitFromPlateau(driver),
    playBumperAlley,
    playSlipstream,
    playGrandTour,
];

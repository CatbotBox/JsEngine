import type {MarbleDriver, Waypoint} from "./driver";
import {collectGemAt, rideBoost} from "./levelRoutes";
import type {BoostRide} from "./levelRoutes";

export interface World3Play {
    readonly toCheckpoint: (driver: MarbleDriver) => boolean;
    readonly offTheEdge: readonly Waypoint[];
    readonly fromCheckpoint: (driver: MarbleDriver) => boolean;
    readonly forGems: (driver: MarbleDriver) => boolean;
}

const HALF_TURN_RAD = Math.PI;
const COUNTERCLOCKWISE = 1;
const CLOCKWISE = -1;
const FERRY_END_UNITS = 0.05;
const FERRY_BOARDING_MS = 800;
const FERRY_OFF_UNITS = 0.3;

interface ArmSpot {
    readonly name: string;
    readonly pivot: Waypoint;
    readonly turn: typeof COUNTERCLOCKWISE | typeof CLOCKWISE;
}

interface ArmGap {
    readonly arm: ArmSpot;
    readonly wait: Waypoint;
    readonly watched: Waypoint;
    readonly leastRad: number;
    readonly mostRad: number;
}

interface FerryLean {
    readonly untilX: number;
    readonly offset: Waypoint;
}

interface FerryRide {
    readonly name: string;
    readonly dock: Waypoint;
    readonly dockedX: number;
    readonly landedX: number;
    readonly landing: Waypoint;
    readonly leans: readonly FerryLean[];
}

function radiansUntilArm(driver: MarbleDriver, {name, pivot, turn}: ArmSpot, [x, z]: Waypoint): number {
    const ahead = turn * (Math.atan2(z - pivot[1], x - pivot[0]) + driver.sweeperAngleRad(name));
    return (ahead % HALF_TURN_RAD + HALF_TURN_RAD) % HALF_TURN_RAD;
}

function waitForGap(driver: MarbleDriver, {arm, wait, watched, leastRad, mostRad}: ArmGap): boolean {
    return driver.follow([wait]) && driver.steerUntil(() => wait[0], () => wait[1], () => {
        const ahead = radiansUntilArm(driver, arm, watched);
        return ahead >= leastRad && ahead <= mostRad;
    });
}

function boardFerry(driver: MarbleDriver, {name, dock, dockedX}: FerryRide): boolean {
    const boarding = () => Math.abs(driver.platform(name).x - dockedX) <= FERRY_END_UNITS && driver.platform(name).pauseRemainingMs >= FERRY_BOARDING_MS;
    return driver.follow([dock]) && driver.steerUntil(() => dock[0], () => dock[1], boarding);
}

function rideFerry(driver: MarbleDriver, ride: FerryRide): boolean {
    const {name, dockedX, landedX, landing, leans} = ride, heading = Math.sign(landedX - dockedX);
    const landed = () => Math.abs(driver.platform(name).x - landedX) <= FERRY_END_UNITS;
    if (!boardFerry(driver, ride)) return false;
    for (const {untilX, offset} of leans) {
        if (!driver.rideOffsetUntil(name, offset, () => landed() || (driver.platform(name).x - untilX) * heading > 0)) return false;
    }
    return driver.steerUntil(() => landing[0], () => landing[1], () => (driver.marble().x - landing[0]) * heading > -FERRY_OFF_UNITS);
}

const NAUTILUS_ARM: ArmSpot = {name: "sweeperHeart", pivot: [0, 0], turn: COUNTERCLOCKWISE};
const NAUTILUS_SHELL_GAP: ArmGap = {arm: NAUTILUS_ARM, wait: [-4.4, -1.8], watched: [-2, -2], leastRad: 1.6, mostRad: 2.1};
const NAUTILUS_TO_NORTH_EAST: readonly Waypoint[] = [[3.8, -5], [4.9, -4.6], [4.9, 0], [4.9, 4], [4.6, 5]];
const NAUTILUS_TO_THE_DOOR: readonly Waypoint[] = [[0, 5], [-4, 5], [-5, 4], [-5, 0]];
const NAUTILUS_INTO_THE_SHELL: readonly Waypoint[] = [[-2, -2.1], [1.6, -2.1], [2.1, -1.4]];
const NAUTILUS_TO_GOAL: readonly Waypoint[] = [[2.1, 1.4], [1.4, 2.1], [-1.8, 2]];

const NAUTILUS_GAP_GEM: Waypoint = [1.4, -4.3];
const NAUTILUS_ICE_GEM: Waypoint = [-0.6, 4.5];
const NAUTILUS_HUB_GEM: Waypoint = [1.4, 0.2];
const NAUTILUS_PAST_THE_ICE: readonly Waypoint[] = [[-2.6, 5], [-4, 5], [-5, 4], [-5, 0]];

export function playNautilusForGems(driver: MarbleDriver): boolean {
    return collectGemAt(driver, NAUTILUS_GAP_GEM) && driver.follow(NAUTILUS_TO_NORTH_EAST)
        && collectGemAt(driver, NAUTILUS_ICE_GEM) && driver.follow(NAUTILUS_PAST_THE_ICE) && waitForGap(driver, NAUTILUS_SHELL_GAP)
        && driver.follow(NAUTILUS_INTO_THE_SHELL) && collectGemAt(driver, NAUTILUS_HUB_GEM) && driver.follow(NAUTILUS_TO_GOAL, () => driver.won);
}

const TURNSTILE_ARM: ArmSpot = {name: "sweeperTurnstile", pivot: [0, 0], turn: CLOCKWISE};
const TURNSTILE_WEST_GAP: ArmGap = {arm: TURNSTILE_ARM, wait: [-3.6, 0], watched: [-2, 0], leastRad: 2.2, mostRad: 2.7};
const TURNSTILE_NORTH_GAP: ArmGap = {arm: TURNSTILE_ARM, wait: [0, 3.6], watched: [0, 2], leastRad: 2.2, mostRad: 2.7};
const TURNSTILE_EAST_GAP: ArmGap = {arm: TURNSTILE_ARM, wait: [3.6, 0], watched: [2, 0], leastRad: 2.2, mostRad: 2.7};
const TURNSTILE_TO_NORTH: readonly Waypoint[] = [[-2, 0.8], [-1.6, 1.8], [-0.4, 2.3], [0, 3.6]];
const TURNSTILE_NORTH_SWITCH: readonly Waypoint[] = [[0, 4.8]];
const TURNSTILE_TO_EAST: readonly Waypoint[] = [[0.8, 2], [1.8, 1.6], [2.3, 0.4], [3.6, 0], [4.8, 0]];
const TURNSTILE_TO_SOUTH: readonly Waypoint[] = [[2, -0.8], [1.6, -1.8], [0.4, -2.3], [0, -3.4]];
const TURNSTILE_GOAL: readonly Waypoint[] = [[0, -4.8]];

const TURNSTILE_CORNER_GEM: Waypoint = [-1.8, -1.8];
const TURNSTILE_NORTH_GEM: Waypoint = [0.9, 4.4];
const TURNSTILE_SAND_GEM: Waypoint = [-1.1, -3.6];
const TURNSTILE_CORNER_GAP: ArmGap = {arm: TURNSTILE_ARM, wait: [-1.9, -1.8], watched: [-2, 0], leastRad: 2.2, mostRad: 2.7};
const TURNSTILE_CORNER_TO_NORTH: readonly Waypoint[] = [[-2.2, -0.6], [-2, 0.8], [-1.6, 1.8], [-0.4, 2.3], [0, 3.6]];

export function playTurnstileForGems(driver: MarbleDriver): boolean {
    return waitForGap(driver, TURNSTILE_WEST_GAP) && collectGemAt(driver, TURNSTILE_CORNER_GEM) && waitForGap(driver, TURNSTILE_CORNER_GAP)
        && driver.follow(TURNSTILE_CORNER_TO_NORTH) && collectGemAt(driver, TURNSTILE_NORTH_GEM) && driver.follow(TURNSTILE_NORTH_SWITCH)
        && waitForGap(driver, TURNSTILE_NORTH_GAP) && driver.follow(TURNSTILE_TO_EAST)
        && waitForGap(driver, TURNSTILE_EAST_GAP) && driver.follow(TURNSTILE_TO_SOUTH) && collectGemAt(driver, TURNSTILE_SAND_GEM)
        && driver.follow(TURNSTILE_GOAL, () => driver.won);
}

const BREAKWATER_EAST_FERRY: FerryRide = {
    name: "ferryEast", dock: [-4.1, -2.2], dockedX: -2.6, landedX: 2.6, landing: [4.6, -1.6],
    leans: [{untilX: -0.9, offset: [0, -0.35]}, {untilX: 2.6, offset: [0, 0.35]}],
};
const BREAKWATER_WEST_FERRY: FerryRide = {
    name: "ferryWest", dock: [4.1, 1.6], dockedX: 2.6, landedX: -2.6, landing: [-4.6, 1.8],
    leans: [{untilX: 0.9, offset: [0, 0.35]}, {untilX: -2.6, offset: [0, -0.35]}],
};
const BREAKWATER_ALONG_THE_QUAY: readonly Waypoint[] = [[-4, -5], [-4.6, -3.4]];
const BREAKWATER_TO_GOAL: readonly Waypoint[] = [[-4.6, 4.6], [-2, 5], [2, 5], [4.6, 4.9]];

const BREAKWATER_DOCK_GEM: Waypoint = [4.9, -2.7];
const BREAKWATER_QUAY_GEM: Waypoint = [1, 4.5];
const BREAKWATER_WEST_FERRY_BY_THE_GEM: FerryRide = {
    ...BREAKWATER_WEST_FERRY, leans: [{untilX: 0.9, offset: [0, 0.35]}, {untilX: -2.6, offset: [0, -0.7]}],
};
const BREAKWATER_ALONG_THE_NORTH: readonly Waypoint[] = [[-4.6, 4.6], [-2, 5]];
const BREAKWATER_QUAY_TO_GOAL: readonly Waypoint[] = [[2.4, 5], [4.6, 4.9]];

export function playBreakwaterForGems(driver: MarbleDriver): boolean {
    return driver.follow(BREAKWATER_ALONG_THE_QUAY) && rideFerry(driver, BREAKWATER_EAST_FERRY) && collectGemAt(driver, BREAKWATER_DOCK_GEM)
        && rideFerry(driver, BREAKWATER_WEST_FERRY_BY_THE_GEM) && driver.follow(BREAKWATER_ALONG_THE_NORTH) && collectGemAt(driver, BREAKWATER_QUAY_GEM)
        && driver.follow(BREAKWATER_QUAY_TO_GOAL, () => driver.won);
}

const SKI_JUMP_LANDED_X = 3.8;
const SKI_JUMP_LANDED_Z = -3.6;
const SKI_JUMP_OFF_THE_PLATEAU: BoostRide = {lineUp: [[-5, 0.6], [-5, 3.8], [-4.4, 4.8]], aim: [4.6, 4.7], landed: marble => marble.x > SKI_JUMP_LANDED_X};
const SKI_JUMP_TO_SOUTH: BoostRide = {lineUp: [[4.7, 4.4]], aim: [4.8, -5], landed: marble => marble.z < SKI_JUMP_LANDED_Z};
const SKI_JUMP_UP_THE_WEST: readonly Waypoint[] = [[-4.8, -1]];
const SKI_JUMP_TO_THE_SWITCH: readonly Waypoint[] = [[3, -5.1], [0, -5.2], [-1.9, -5]];
const SKI_JUMP_LAUNCH_LINE_UP: readonly Waypoint[] = [[-0.6, -5.1], [0, -4.6]];
const SKI_JUMP_ONTO_THE_ICE: readonly Waypoint[] = [[3, -5.1], [1, -5.2]];
const SKI_JUMP_LAUNCH_FROM_THE_EAST: readonly Waypoint[] = [[0.3, -5], [0, -4.6]];
const SKI_JUMP_OVER_THE_GAP_Z = -1.6;
const SKI_JUMP_GOAL: Waypoint = [0, 1];

function jumpToTheIsland(driver: MarbleDriver): boolean {
    return driver.follow(SKI_JUMP_TO_THE_SWITCH) && rideBoost(driver, {lineUp: SKI_JUMP_LAUNCH_LINE_UP, aim: SKI_JUMP_GOAL, landed: () => driver.won});
}

export function jumpWithoutTheSwitch(driver: MarbleDriver): boolean {
    return rideBoost(driver, SKI_JUMP_TO_SOUTH) && driver.follow(SKI_JUMP_ONTO_THE_ICE)
        && rideBoost(driver, {lineUp: SKI_JUMP_LAUNCH_FROM_THE_EAST, aim: SKI_JUMP_GOAL, landed: marble => marble.z > SKI_JUMP_OVER_THE_GAP_Z});
}

const SKI_JUMP_EDGE_GEM: Waypoint = [-4.4, -1.4];
const SKI_JUMP_ICE_GEM: Waypoint = [1.8, 3.9];
const SKI_JUMP_BACK_TO_THE_SAND: readonly Waypoint[] = [[4.4, 4.7]];
const SKI_JUMP_TO_SOUTH_ALONG_THE_EDGE: BoostRide = {...SKI_JUMP_TO_SOUTH, lineUp: [[4.4, 4.2]], aim: [4.4, -5]};

export function playSkiJumpForGems(driver: MarbleDriver): boolean {
    return collectGemAt(driver, SKI_JUMP_EDGE_GEM) && rideBoost(driver, SKI_JUMP_OFF_THE_PLATEAU) && collectGemAt(driver, SKI_JUMP_ICE_GEM)
        && driver.follow(SKI_JUMP_BACK_TO_THE_SAND) && rideBoost(driver, SKI_JUMP_TO_SOUTH_ALONG_THE_EDGE) && jumpToTheIsland(driver);
}

const HOURGLASS_ARM: ArmSpot = {name: "sweeperNorth", pivot: [-2.4, 4.2], turn: COUNTERCLOCKWISE};
const HOURGLASS_OVER_THE_ARM: ArmGap = {arm: HOURGLASS_ARM, wait: [-0.4, 4.9], watched: [-1.4, 5], leastRad: 2, mostRad: 2.6};
const HOURGLASS_UNDER_THE_ARM: ArmGap = {arm: HOURGLASS_ARM, wait: [-4.7, 4.8], watched: [-3.4, 3.8], leastRad: 1.8, mostRad: 2.8};
const HOURGLASS_TO_THE_NECK_SWITCH: readonly Waypoint[] = [[-1.2, -3.8], [0.3, -3.7], [1, -4.6], [2, -5.2], [4.7, -4.9]];
const HOURGLASS_UP_THE_NECK: readonly Waypoint[] = [[2, -5.2], [1, -4.6], [0.4, -3.4], [0, -2.4], [-0.2, 0], [-0.2, 3]];
const HOURGLASS_TO_THE_TIMED_SWITCH: readonly Waypoint[] = [[-2.4, 5.2], [-4.7, 4.8]];
const HOURGLASS_ROUND_THE_ARM: readonly Waypoint[] = [[-3.5, 4.2], [-2.8, 3], [-0.6, 3]];
const HOURGLASS_DOWN_THE_ICE: readonly Waypoint[] = [[-0.5, 1], [-0.5, -2]];
const HOURGLASS_TO_THE_VAULT: readonly Waypoint[] = [[-1.2, -3.6], [-2.6, -4.7], [-4.9, -4.8]];

export function pressTheTimedSwitch(driver: MarbleDriver): boolean {
    return waitForGap(driver, HOURGLASS_OVER_THE_ARM) && driver.follow(HOURGLASS_TO_THE_TIMED_SWITCH) && waitForGap(driver, HOURGLASS_UNDER_THE_ARM)
        && driver.follow(HOURGLASS_ROUND_THE_ARM);
}

const HOURGLASS_STEP_GEM: Waypoint = [3.1, -2.4];
const HOURGLASS_CORNER_GEM: Waypoint = [5, 5];
const HOURGLASS_NECK_GEM: Waypoint = [-0.9, 0];
const HOURGLASS_ONTO_THE_STEP: readonly Waypoint[] = [[3.2, -4.6], [3.1, -3.2]];
const HOURGLASS_STEP_TO_THE_NORTH: readonly Waypoint[] = [[1.6, -2.8], [0, -2.6], [-0.2, 0], [0, 3]];
const HOURGLASS_ACROSS_THE_SAND: readonly Waypoint[] = [[2, 4.6]];
const HOURGLASS_BACK_ACROSS_THE_SAND: readonly Waypoint[] = [[2, 4.9]];
const HOURGLASS_OFF_THE_ICE: readonly Waypoint[] = [[-0.5, -2]];

export function playHourglassForGems(driver: MarbleDriver): boolean {
    return driver.follow(HOURGLASS_TO_THE_NECK_SWITCH) && driver.follow(HOURGLASS_ONTO_THE_STEP) && collectGemAt(driver, HOURGLASS_STEP_GEM)
        && driver.follow(HOURGLASS_STEP_TO_THE_NORTH) && driver.follow(HOURGLASS_ACROSS_THE_SAND) && collectGemAt(driver, HOURGLASS_CORNER_GEM)
        && driver.follow(HOURGLASS_BACK_ACROSS_THE_SAND) && pressTheTimedSwitch(driver) && collectGemAt(driver, HOURGLASS_NECK_GEM)
        && driver.follow(HOURGLASS_OFF_THE_ICE) && driver.follow(HOURGLASS_TO_THE_VAULT, () => driver.won);
}

const CITADEL_ARM: ArmSpot = {name: "sweeperEast", pivot: [3.3, 0.3], turn: COUNTERCLOCKWISE};
const CITADEL_ICE_GAP: ArmGap = {arm: CITADEL_ARM, wait: [4.8, 2.9], watched: [4.8, 0.3], leastRad: 1.5, mostRad: 2.8};
const CITADEL_FERRY: FerryRide = {name: "ferryNorth", dock: [-3.8, 5], dockedX: -2.2, landedX: 2.2, landing: [4.4, 4.8], leans: [{untilX: 2.2, offset: [0, 0]}]};
const CITADEL_LANDED_X = 1.4;
const CITADEL_OVER_THE_GAP: BoostRide = {lineUp: [[4.8, -3.8]], aim: [-2, -5], landed: marble => marble.x < CITADEL_LANDED_X};
const CITADEL_PAST_THE_BUMPERS: readonly Waypoint[] = [[-5.1, -3], [-5.1, -1.6], [-4.1, -0.4], [-4, 0.6], [-4.7, 3.2]];
const CITADEL_DOWN_THE_ICE: readonly Waypoint[] = [[4.9, 0], [4.8, -2], [4.8, -3.4]];
const CITADEL_RAMP_SWITCH: readonly Waypoint[] = [[-1.9, -5]];
const CITADEL_UP_THE_RAMP: readonly Waypoint[] = [[-0.2, -4.7], [0, -2.4]];
const CITADEL_GOAL: readonly Waypoint[] = [[0, 0.6]];

export function pressTheRampSwitch(driver: MarbleDriver): boolean {
    return rideBoost(driver, CITADEL_OVER_THE_GAP) && driver.follow(CITADEL_RAMP_SWITCH);
}

export function raceUpTheRamp(driver: MarbleDriver): boolean {
    return driver.follow(CITADEL_RAMP_SWITCH) && driver.follow(CITADEL_UP_THE_RAMP) && driver.follow(CITADEL_GOAL, () => driver.won);
}

const CITADEL_BUMPER_GEM: Waypoint = [-4, -0.9];
const CITADEL_CORNER_GEM: Waypoint = [5, 5];
const CITADEL_KEEP_GEM: Waypoint = [-1.1, -0.6];
const CITADEL_PAST_THE_INNER_BUMPER: readonly Waypoint[] = [[-5.1, -3], [-5.1, -1.4]];
const CITADEL_PAST_THE_OUTER_BUMPER: readonly Waypoint[] = [[-4, 0.6], [-4.7, 3.2]];
const CITADEL_ONTO_THE_KEEP: readonly Waypoint[] = [[-0.2, -0.9]];

export function playCitadelForGems(driver: MarbleDriver): boolean {
    return driver.follow(CITADEL_PAST_THE_INNER_BUMPER) && collectGemAt(driver, CITADEL_BUMPER_GEM) && driver.follow(CITADEL_PAST_THE_OUTER_BUMPER)
        && rideFerry(driver, CITADEL_FERRY) && collectGemAt(driver, CITADEL_CORNER_GEM) && waitForGap(driver, CITADEL_ICE_GAP) && driver.follow(CITADEL_DOWN_THE_ICE)
        && rideBoost(driver, CITADEL_OVER_THE_GAP) && driver.follow(CITADEL_RAMP_SWITCH) && driver.follow(CITADEL_UP_THE_RAMP) && driver.follow(CITADEL_ONTO_THE_KEEP)
        && collectGemAt(driver, CITADEL_KEEP_GEM) && driver.follow(CITADEL_GOAL, () => driver.won);
}

const NAUTILUS: World3Play = {
    toCheckpoint: driver => driver.follow(NAUTILUS_TO_NORTH_EAST),
    offTheEdge: [[3.4, 3.7]],
    fromCheckpoint: driver => driver.follow(NAUTILUS_TO_THE_DOOR) && waitForGap(driver, NAUTILUS_SHELL_GAP)
        && driver.follow(NAUTILUS_INTO_THE_SHELL) && driver.follow(NAUTILUS_TO_GOAL, () => driver.won),
    forGems: playNautilusForGems,
};

const TURNSTILE: World3Play = {
    toCheckpoint: driver => waitForGap(driver, TURNSTILE_WEST_GAP) && driver.follow(TURNSTILE_TO_NORTH),
    offTheEdge: [[2.4, 3.8]],
    fromCheckpoint: driver => driver.follow(TURNSTILE_NORTH_SWITCH) && waitForGap(driver, TURNSTILE_NORTH_GAP) && driver.follow(TURNSTILE_TO_EAST)
        && waitForGap(driver, TURNSTILE_EAST_GAP) && driver.follow(TURNSTILE_TO_SOUTH) && driver.follow(TURNSTILE_GOAL, () => driver.won),
    forGems: playTurnstileForGems,
};

const BREAKWATER: World3Play = {
    toCheckpoint: driver => driver.follow(BREAKWATER_ALONG_THE_QUAY) && rideFerry(driver, BREAKWATER_EAST_FERRY) && rideFerry(driver, BREAKWATER_WEST_FERRY),
    offTheEdge: [[-2.7, 3.4]],
    fromCheckpoint: driver => driver.follow(BREAKWATER_TO_GOAL, () => driver.won),
    forGems: playBreakwaterForGems,
};

const SKI_JUMP: World3Play = {
    toCheckpoint: driver => driver.follow(SKI_JUMP_UP_THE_WEST) && rideBoost(driver, SKI_JUMP_OFF_THE_PLATEAU),
    offTheEdge: [[2.8, 2.4]],
    fromCheckpoint: driver => rideBoost(driver, SKI_JUMP_TO_SOUTH) && jumpToTheIsland(driver),
    forGems: playSkiJumpForGems,
};

const HOURGLASS: World3Play = {
    toCheckpoint: driver => driver.follow(HOURGLASS_TO_THE_NECK_SWITCH) && driver.follow(HOURGLASS_UP_THE_NECK),
    offTheEdge: [[2.4, 1.2]],
    fromCheckpoint: driver => pressTheTimedSwitch(driver) && driver.follow(HOURGLASS_DOWN_THE_ICE) && driver.follow(HOURGLASS_TO_THE_VAULT, () => driver.won),
    forGems: playHourglassForGems,
};

const CITADEL: World3Play = {
    toCheckpoint: driver => driver.follow(CITADEL_PAST_THE_BUMPERS) && rideFerry(driver, CITADEL_FERRY) && waitForGap(driver, CITADEL_ICE_GAP) && driver.follow(CITADEL_DOWN_THE_ICE),
    offTheEdge: [[2.6, -2.6]],
    fromCheckpoint: driver => rideBoost(driver, CITADEL_OVER_THE_GAP) && raceUpTheRamp(driver),
    forGems: playCitadelForGems,
};

export const WORLD3_PLAYS: readonly World3Play[] = [NAUTILUS, TURNSTILE, BREAKWATER, SKI_JUMP, HOURGLASS, CITADEL];

function playThrough({toCheckpoint, fromCheckpoint}: World3Play): (driver: MarbleDriver) => boolean {
    return driver => toCheckpoint(driver) && fromCheckpoint(driver);
}

export const playNautilus = playThrough(NAUTILUS);
export const playTurnstile = playThrough(TURNSTILE);
export const playBreakwater = playThrough(BREAKWATER);
export const playSkiJump = playThrough(SKI_JUMP);
export const playHourglass = playThrough(HOURGLASS);
export const playCitadel = playThrough(CITADEL);

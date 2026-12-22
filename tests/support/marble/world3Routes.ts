import type {MarbleDriver, Waypoint} from "./driver";
import {collectGemAt} from "./levelRoutes";
import {waitForGap} from "./world4Routes";
import type {ArmGap} from "./world4Routes";
import type {WorldPlay} from "./worldPlays";

const FLOOR_REST_UNITS = 0.4;
const IN_FLIGHT_UNITS = 0.5;
const LANDED_UNITS = 0.06;
const KEEP_UNITS = 0.8;

interface Hop {
    readonly lineUp: readonly Waypoint[];
    readonly landing: Waypoint;
    readonly surfaceUnits?: number;
}

export function hop(driver: MarbleDriver, {lineUp, landing, surfaceUnits = 0}: Hop, stop: () => boolean = () => false): boolean {
    let grounded = false, flew = false;
    const landed = () => {
        const {y} = driver.marble();
        grounded ||= y < surfaceUnits + FLOOR_REST_UNITS + LANDED_UNITS || y < FLOOR_REST_UNITS + LANDED_UNITS;
        flew ||= grounded && y > FLOOR_REST_UNITS + IN_FLIGHT_UNITS;
        return stop() || (flew && Math.abs(y - surfaceUnits - FLOOR_REST_UNITS) < LANDED_UNITS);
    };
    return driver.follow(lineUp) && driver.steerUntil(() => landing[0], () => landing[1], landed);
}

const YARD_NORTH: Hop = {lineUp: [[-4.7, -4]], landing: [-4.6, 2.6]};
const YARD_EAST: Hop = {lineUp: [[-4.9, 3.8]], landing: [-0.2, 3.9]};
const YARD_SOUTH: Hop = {lineUp: [[-0.9, 4]], landing: [-0.7, -2]};
const YARD_EAST_AGAIN: Hop = {lineUp: [[-0.9, -3.3]], landing: [3.8, -3.8]};
const YARD_NORTH_AGAIN: Hop = {lineUp: [[3.9, -4]], landing: [3.9, 3]};
const YARD_GOAL: readonly Waypoint[] = [[3.9, 3.8]];
const YARD_CORNER_GEM: Waypoint = [-3.1, -1.4];
const YARD_HOLE_GEM: Waypoint = [-1.2, -3.7];
const YARD_OVER_THE_FENCE_GEM: Hop = {lineUp: [[-5, 4.9], [-4.2, 4.4]], landing: [-0.4, 1.8]};

const SPRING_YARD: WorldPlay = {
    toCheckpoint: driver => hop(driver, YARD_NORTH) && hop(driver, YARD_EAST) && driver.follow([[-0.2, 4]]),
    offTheEdge: [[-0.9, 4], [-0.9, -2], [-1.2, -3.6], [-1.2, -6]],
    fromCheckpoint: driver => hop(driver, YARD_SOUTH) && hop(driver, YARD_EAST_AGAIN) && hop(driver, YARD_NORTH_AGAIN, () => driver.won) && driver.follow(YARD_GOAL, () => driver.won),
    forGems: driver => driver.follow([[-3.4, -3]]) && collectGemAt(driver, YARD_CORNER_GEM) && hop(driver, YARD_NORTH) && hop(driver, YARD_OVER_THE_FENCE_GEM)
        && hop(driver, YARD_SOUTH) && collectGemAt(driver, YARD_HOLE_GEM) && hop(driver, YARD_EAST_AGAIN) && hop(driver, YARD_NORTH_AGAIN, () => driver.won) && driver.follow(YARD_GOAL, () => driver.won),
};

const LEAP_TO_THE_SOUTH_STONE: Hop = {lineUp: [], landing: [-0.4, -4.65]};
const LEAP_TO_SOUTH_EAST: Hop = {lineUp: [], landing: [4.4, -4.8]};
const LEAP_TO_THE_EAST: Hop = {lineUp: [[4.6, -5.1]], landing: [4.6, 0.1]};
const LEAP_ALONG_THE_WALKWAY: readonly Waypoint[] = [[3, 0.4], [0, 0.4], [-3, 0.4]];
const LEAP_TO_NORTH_WEST: Hop = {lineUp: [[-4.6, -0.6]], landing: [-4.6, 4.5]};
const LEAP_TO_THE_NORTH_STONE: Hop = {lineUp: [[-5, 4.5]], landing: [-0.4, 4.6]};
const LEAP_TO_THE_GOAL: Hop = {lineUp: [], landing: [4.4, 4.6]};
const LEAP_CORNER_GEM: Waypoint = [3.6, -5.4];
const LEAP_WALKWAY_GEM: Waypoint = [0, 0];
const LEAP_THROUGH_THE_GAP_GEM: Hop = {lineUp: [[-5, 4.6]], landing: [-0.6, 5.3]};

const LEAPFROG: WorldPlay = {
    toCheckpoint: driver => hop(driver, LEAP_TO_THE_SOUTH_STONE) && hop(driver, LEAP_TO_SOUTH_EAST) && hop(driver, LEAP_TO_THE_EAST) && driver.follow([[4.6, 0.3]]),
    offTheEdge: [[2, -1.4]],
    fromCheckpoint: driver => driver.follow(LEAP_ALONG_THE_WALKWAY) && hop(driver, LEAP_TO_NORTH_WEST) && hop(driver, LEAP_TO_THE_NORTH_STONE) && hop(driver, LEAP_TO_THE_GOAL, () => driver.won)
        && driver.follow([[4.5, 4.6]], () => driver.won),
    forGems: driver => hop(driver, LEAP_TO_THE_SOUTH_STONE) && hop(driver, LEAP_TO_SOUTH_EAST) && collectGemAt(driver, LEAP_CORNER_GEM) && hop(driver, LEAP_TO_THE_EAST)
        && driver.follow([[3, 0.4]]) && collectGemAt(driver, LEAP_WALKWAY_GEM) && driver.follow([[-2, 0.4], [-3.4, 0.2]]) && hop(driver, LEAP_TO_NORTH_WEST)
        && hop(driver, LEAP_THROUGH_THE_GAP_GEM) && hop(driver, LEAP_TO_THE_GOAL, () => driver.won) && driver.follow([[4.5, 4.6]], () => driver.won),
};

const CAROUSEL_TO_NORTH_EAST: readonly Waypoint[] = [[3.4, -4.8], [4.9, -4], [4.8, 0], [4.8, 4.2]];
const CAROUSEL_TO_THE_DOOR: readonly Waypoint[] = [[0, 5], [-4, 4.8], [-4.8, 3.6], [-4.8, 0]];
const CAROUSEL_TO_GOAL: readonly Waypoint[] = [[-4.4, -0.7], [-1.6, -0.6], [0.4, 0.3]];
const CAROUSEL_SPUR_GEM: Waypoint = [1.4, -3];
const CAROUSEL_BELT_GEM: Waypoint = [0, 4.3];
const CAROUSEL_PLAZA_GEM: Waypoint = [2.2, 1.7];

const CAROUSEL: WorldPlay = {
    toCheckpoint: driver => driver.follow(CAROUSEL_TO_NORTH_EAST),
    offTheEdge: [[0, 4.4], [0, 2.8]],
    fromCheckpoint: driver => driver.follow(CAROUSEL_TO_THE_DOOR) && driver.follow(CAROUSEL_TO_GOAL, () => driver.won),
    forGems: driver => driver.follow([[1.4, -4.8]]) && collectGemAt(driver, CAROUSEL_SPUR_GEM) && driver.follow([[1.6, -4.6]]) && driver.follow(CAROUSEL_TO_NORTH_EAST)
        && collectGemAt(driver, CAROUSEL_BELT_GEM) && driver.follow([[-1.6, 5], [-4, 4.8], [-4.8, 3.6], [-4.8, 0], [-4.4, -0.7], [-1.6, -0.9], [1.6, -0.9]])
        && collectGemAt(driver, CAROUSEL_PLAZA_GEM) && driver.follow([[0.4, 0.4]], () => driver.won),
};

const UNDERTOW_TO_SOUTH_EAST: readonly Waypoint[] = [[-3.2, -5], [-0.4, -5], [1, -4.8], [3.4, -4.9], [4.7, -4.9]];
const UNDERTOW_TO_THE_GOAL: readonly Waypoint[] = [[4.9, -3.8], [4.8, -1], [4.6, 0.2], [3.2, 0.2], [0.4, 0], [-0.6, -0.2], [-3, 0], [-4.6, 0], [-4.8, 1], [-4.8, 4.4], [-3.6, 5], [2.8, 5]];
const UNDERTOW_FIRST_GEM: Waypoint = [-1.9, -4.2];
const UNDERTOW_THIRD_GEM: Waypoint = [2.2, -0.8];
const UNDERTOW_LAST_GEM: Waypoint = [-0.8, 4.2];

const UNDERTOW: WorldPlay = {
    toCheckpoint: driver => driver.follow(UNDERTOW_TO_SOUTH_EAST),
    offTheEdge: [[3.2, -4.6], [2.4, -7]],
    fromCheckpoint: driver => driver.follow(UNDERTOW_TO_THE_GOAL, () => driver.won),
    forGems: driver => driver.follow([[-3.2, -5]]) && collectGemAt(driver, UNDERTOW_FIRST_GEM) && driver.follow([[-0.4, -4.9], [1, -4.8], [3.4, -4.9], [4.7, -4.9], [4.9, -3.8], [4.8, -1], [4.6, 0.2]])
        && collectGemAt(driver, UNDERTOW_THIRD_GEM) && driver.follow([[0.4, 0], [-0.6, -0.2], [-3, 0], [-4.6, 0], [-4.8, 1], [-4.8, 4.4], [-3.6, 5], [-1.8, 4.8]])
        && collectGemAt(driver, UNDERTOW_LAST_GEM) && driver.follow([[0.4, 5], [2.8, 5]], () => driver.won),
};

const TRIP_NORTH: Hop = {lineUp: [[-5, -3]], landing: [-4.8, 4.3]};
const TRIP_EAST: Hop = {lineUp: [[-3.6, 5]], landing: [4.4, 4.9]};
const TRIP_TO_THE_STONE: Hop = {lineUp: [[5, 3.8], [5.3, 1]], landing: [1.4, 0.5]};
const TRIP_ONTO_THE_BELT: Hop = {lineUp: [[1.3, 1]], landing: [1.8, -4.4]};
const TRIP_HOME: Hop = {lineUp: [], landing: [-2.2, -4.8]};
const TRIP_RUNWAY_GEM: Waypoint = [-4.3, -2];
const TRIP_BELT_GEM: Waypoint = [-2.2, 4.3];
const TRIP_STONE_GEM: Waypoint = [0.4, 1.4];

const ROUND_TRIP: WorldPlay = {
    toCheckpoint: driver => hop(driver, TRIP_NORTH) && driver.follow([[-4.6, 4.6]]),
    offTheEdge: [[-3.4, 2.2]],
    fromCheckpoint: driver => hop(driver, TRIP_EAST) && hop(driver, TRIP_TO_THE_STONE) && hop(driver, TRIP_ONTO_THE_BELT) && hop(driver, TRIP_HOME, () => driver.won),
    forGems: driver => collectGemAt(driver, TRIP_RUNWAY_GEM) && hop(driver, {...TRIP_NORTH, lineUp: [[-5, -1.6]]}) && driver.follow([[-4.2, 5]]) && collectGemAt(driver, TRIP_BELT_GEM)
        && hop(driver, {...TRIP_EAST, lineUp: [[-1.4, 5]]}) && hop(driver, TRIP_TO_THE_STONE) && collectGemAt(driver, TRIP_STONE_GEM)
        && hop(driver, TRIP_ONTO_THE_BELT) && hop(driver, TRIP_HOME, () => driver.won),
};

const HARBOUR_NORTH_GAP: ArmGap = {arm: {name: "sweeperNorth", pivot: [-1, 3.5], turn: 1}, wait: [-3.6, 5.2], watched: [-2, 4.9], leastRad: 2, mostRad: 2.6};
const HARBOUR_NORTH: Hop = {lineUp: [[-4.8, -4.6], [-5, -2.8], [-5, -1]], landing: [-4.6, 4.6]};
const HARBOUR_OVER_THE_ICE: readonly Waypoint[] = [[1.6, 5.2]];
const HARBOUR_SWITCH: readonly Waypoint[] = [[5, 4.8]];
const HARBOUR_TO_THE_KEEP: Hop = {lineUp: [[4.9, 3], [5.2, -1.6]], landing: [0, -2.8], surfaceUnits: KEEP_UNITS};
const HARBOUR_GOAL: readonly Waypoint[] = [[-0.1, 0.4]];
const HARBOUR_BELT_GEM: Waypoint = [-4.3, -2.4];
const HARBOUR_ARM_GEM: Waypoint = [1, 4.3];
const HARBOUR_KEEP_GEM: Waypoint = [-1.4, -3.5];

export function pressTheHarbourSwitch(driver: MarbleDriver): boolean {
    return driver.follow(HARBOUR_SWITCH);
}

const SKY_HARBOUR: WorldPlay = {
    toCheckpoint: driver => hop(driver, HARBOUR_NORTH) && waitForGap(driver, HARBOUR_NORTH_GAP) && driver.follow(HARBOUR_OVER_THE_ICE) && driver.follow([[3, 4.8]]),
    offTheEdge: [[2.2, 2.8]],
    fromCheckpoint: driver => driver.follow(HARBOUR_SWITCH) && hop(driver, HARBOUR_TO_THE_KEEP) && driver.follow(HARBOUR_GOAL, () => driver.won),
    forGems: driver => driver.follow([[-4.8, -4.6]]) && collectGemAt(driver, HARBOUR_BELT_GEM) && hop(driver, {...HARBOUR_NORTH, lineUp: [[-5, -1]]}) && waitForGap(driver, HARBOUR_NORTH_GAP)
        && driver.follow(HARBOUR_OVER_THE_ICE) && collectGemAt(driver, HARBOUR_ARM_GEM) && driver.follow([[2, 5]]) && driver.follow(HARBOUR_SWITCH) && hop(driver, HARBOUR_TO_THE_KEEP)
        && driver.follow([[0, -2.8]]) && collectGemAt(driver, HARBOUR_KEEP_GEM) && driver.follow([[-0.1, -2.6]]) && driver.follow(HARBOUR_GOAL, () => driver.won),
};

export const WORLD3_PLAYS: readonly WorldPlay[] = [SPRING_YARD, LEAPFROG, CAROUSEL, UNDERTOW, ROUND_TRIP, SKY_HARBOUR];

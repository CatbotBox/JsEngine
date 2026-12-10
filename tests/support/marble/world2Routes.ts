import type {MarbleDriver, Waypoint} from "./driver";
import {collectGemAt} from "./levelRoutes";

export interface SweeperSpot {
    readonly name: string;
    readonly pivot: Waypoint;
    readonly halfLength: number;
}

export function sweeperCrossingX(driver: MarbleDriver, arm: SweeperSpot, z: number): number {
    const [pivotX, pivotZ] = arm.pivot, angle = driver.sweeperAngleRad(arm.name), along = (pivotZ - z) / Math.sin(angle);
    return Math.abs(along) <= arm.halfLength ? pivotX + along * Math.cos(angle) : Number.NaN;
}

export function sweeperCrossingZ(driver: MarbleDriver, arm: SweeperSpot, x: number): number {
    const [pivotX, pivotZ] = arm.pivot, angle = driver.sweeperAngleRad(arm.name), along = (x - pivotX) / Math.cos(angle);
    return Math.abs(along) <= arm.halfLength ? pivotZ - along * Math.sin(angle) : Number.NaN;
}

function waitAt(driver: MarbleDriver, [x, z]: Waypoint, done: () => boolean): boolean {
    return driver.steerUntil(() => x, () => z, done);
}

export const SWITCHBACK_TO_TIMED_SWITCH: readonly Waypoint[] = [[-1.6, -4.4], [2.6, -4.4], [4.6, -4.2], [4.8, -2.2], [4.6, -0.6]];
export const SWITCHBACK_THROUGH_THE_GATE: readonly Waypoint[] = [[2.2, 0.8], [-2.0, 0.8], [-4.6, 0.6], [-4.7, 2.8]];
export const SWITCHBACK_TO_GOAL: readonly Waypoint[] = [[-3.0, 5.0], [2.0, 5.0], [4.4, 4.6]];

export function playSwitchback(driver: MarbleDriver): boolean {
    return driver.follow(SWITCHBACK_TO_TIMED_SWITCH) && driver.follow(SWITCHBACK_THROUGH_THE_GATE) && driver.follow(SWITCHBACK_TO_GOAL, () => driver.won);
}

export const THIN_ICE_ROUTE: readonly Waypoint[] = [[-1.0, -4.8], [3.0, -4.8], [4.8, -4.4], [4.8, -1.9], [4.8, 0.8], [1.5, 0.9], [-1.5, 0.9], [-4.6, 0.6], [-4.8, 2.7], [-4.6, 4.8], [-2.0, 4.9], [1.0, 4.6], [4.4, 4.6]];

export function playThinIce(driver: MarbleDriver): boolean {
    return driver.follow(THIN_ICE_ROUTE, () => driver.won);
}

const WINDMILLS_BRIDGE_ARM: SweeperSpot = {name: "sweeperBridge", pivot: [2.4, -1.4], halfLength: 3.0};
const WINDMILLS_NORTH_ARM: SweeperSpot = {name: "sweeperNorth", pivot: [0, 3.6], halfLength: 2.0};
const WINDMILLS_BRIDGE_X = 4.7;
const WINDMILLS_NORTH_PATH_Z = 5.0;
const WINDMILLS_ARM_AHEAD_Z = -2.2;
const WINDMILLS_ARM_PAST_X = 0.8;
const WINDMILLS_BRIDGE_WAIT: Waypoint = [4.7, -4.6];
const WINDMILLS_NORTH_WAIT: Waypoint = [2.7, 5.0];
const WINDMILLS_ALONG_THE_SOUTH: readonly Waypoint[] = [[-1.0, -5.0], [3.6, -5.0]];
export const WINDMILLS_TO_BRIDGE: readonly Waypoint[] = [...WINDMILLS_ALONG_THE_SOUTH, WINDMILLS_BRIDGE_WAIT];
export const WINDMILLS_OVER_THE_BRIDGE: readonly Waypoint[] = [[4.7, -1.0], [4.7, 1.4], [4.7, 2.6], [3.4, 5.0], WINDMILLS_NORTH_WAIT];
export const WINDMILLS_PAST_THE_NORTH_ARM: readonly Waypoint[] = [[-2.6, 5.0], [-4.6, 4.4]];
export const WINDMILLS_TO_GOAL: readonly Waypoint[] = [[-4.7, 1.0], [-4.7, -1.2]];

export function playWindmills(driver: MarbleDriver): boolean {
    const bridgeArmAhead = () => sweeperCrossingZ(driver, WINDMILLS_BRIDGE_ARM, WINDMILLS_BRIDGE_X) > WINDMILLS_ARM_AHEAD_Z;
    const northArmPast = () => sweeperCrossingX(driver, WINDMILLS_NORTH_ARM, WINDMILLS_NORTH_PATH_Z) < WINDMILLS_ARM_PAST_X;
    return driver.follow(WINDMILLS_TO_BRIDGE) && waitAt(driver, WINDMILLS_BRIDGE_WAIT, bridgeArmAhead)
        && driver.follow(WINDMILLS_OVER_THE_BRIDGE) && waitAt(driver, WINDMILLS_NORTH_WAIT, northArmPast)
        && driver.follow(WINDMILLS_PAST_THE_NORTH_ARM) && driver.follow(WINDMILLS_TO_GOAL, () => driver.won);
}

const CLOCKWORK_RUNWAY_ARM: SweeperSpot = {name: "sweeperRunway", pivot: [0.5, -2.6], halfLength: 2.8};
const CLOCKWORK_NORTH_ARM: SweeperSpot = {name: "sweeperNorth", pivot: [-0.6, 2.6], halfLength: 3.0};
const CLOCKWORK_RUNWAY_Z = -4.8;
const CLOCKWORK_NORTH_Z = 4.6;
const CLOCKWORK_RUNWAY_ARM_PAST_X = -0.6;
const CLOCKWORK_NORTH_ARM_PAST_X = 0.4;
const CLOCKWORK_RUNWAY_WAIT: Waypoint = [-3.0, -4.8];
const CLOCKWORK_NORTH_WAIT: Waypoint = [2.6, 4.6];
export const CLOCKWORK_DOWN_THE_RUNWAY: readonly Waypoint[] = [[2.0, -4.8], [4.8, -4.7]];
export const CLOCKWORK_UP_THE_EAST: readonly Waypoint[] = [[4.8, -2.4], [4.8, 3.8], [3.4, 4.6], CLOCKWORK_NORTH_WAIT];
export const CLOCKWORK_TO_GOAL: readonly Waypoint[] = [[-2.2, 4.6], [-4.6, 4.4], [-4.7, 2.0], [-4.8, -0.6]];

export function playClockwork(driver: MarbleDriver): boolean {
    const runwayArmPast = () => sweeperCrossingX(driver, CLOCKWORK_RUNWAY_ARM, CLOCKWORK_RUNWAY_Z) > CLOCKWORK_RUNWAY_ARM_PAST_X;
    const northArmPast = () => sweeperCrossingX(driver, CLOCKWORK_NORTH_ARM, CLOCKWORK_NORTH_Z) < CLOCKWORK_NORTH_ARM_PAST_X;
    return driver.follow([CLOCKWORK_RUNWAY_WAIT]) && waitAt(driver, CLOCKWORK_RUNWAY_WAIT, runwayArmPast) && driver.follow(CLOCKWORK_DOWN_THE_RUNWAY)
        && driver.follow(CLOCKWORK_UP_THE_EAST) && waitAt(driver, CLOCKWORK_NORTH_WAIT, northArmPast) && driver.follow(CLOCKWORK_TO_GOAL, () => driver.won);
}

const SWITCHBACK_GATE_GEM: Waypoint = [3.2, -5.0];
const SWITCHBACK_VAULT_GEM: Waypoint = [-5.0, -2.2];
const SWITCHBACK_HOLE_EDGE_GEM: Waypoint = [0, 2.85];
const SWITCHBACK_START_SWITCH_LINE: readonly Waypoint[] = [[-1.6, -4.4], [1.6, -4.6]];
const SWITCHBACK_TIMED_SWITCH_FROM_THE_GATE: readonly Waypoint[] = [[4.6, -4.2], [4.8, -2.2], [4.6, -0.6]];
const SWITCHBACK_TO_THE_VAULT: readonly Waypoint[] = [[2.0, -2.3], [-2.4, -2.3], [-3.4, -2.2]];
const SWITCHBACK_BACK_TO_THE_SWITCH: readonly Waypoint[] = [[-2.4, -2.3], [2.0, -2.3], [4.6, -1.4], [4.6, -0.6]];
const SWITCHBACK_ALONG_THE_HOLE: readonly Waypoint[] = [[-3.0, 2.4]];
const SWITCHBACK_FROM_THE_HOLE_TO_GOAL: readonly Waypoint[] = [[2.0, 2.4], [3.6, 3.4], [4.4, 4.6]];

export function playSwitchbackForGems(driver: MarbleDriver): boolean {
    return driver.follow(SWITCHBACK_START_SWITCH_LINE) && collectGemAt(driver, SWITCHBACK_GATE_GEM) && driver.follow(SWITCHBACK_TIMED_SWITCH_FROM_THE_GATE)
        && driver.follow(SWITCHBACK_TO_THE_VAULT) && collectGemAt(driver, SWITCHBACK_VAULT_GEM) && driver.follow(SWITCHBACK_BACK_TO_THE_SWITCH)
        && driver.follow(SWITCHBACK_THROUGH_THE_GATE) && driver.follow(SWITCHBACK_ALONG_THE_HOLE) && collectGemAt(driver, SWITCHBACK_HOLE_EDGE_GEM)
        && driver.follow(SWITCHBACK_FROM_THE_HOLE_TO_GOAL, () => driver.won);
}

const WINDMILLS_CORNER_GEM: Waypoint = [5.2, -5.2];
const WINDMILLS_ARM_GEM_REACH: Waypoint = [4.3, -1.4];
const WINDMILLS_EDGE_GEM_REACH: Waypoint = [1.6, 5.45];
const WINDMILLS_ONTO_THE_BRIDGE: readonly Waypoint[] = [[4.7, -2.4]];
const WINDMILLS_OFF_THE_BRIDGE: readonly Waypoint[] = [[4.7, 1.4], [4.7, 2.6], [3.4, 5.0], WINDMILLS_NORTH_WAIT];

export function playWindmillsForGems(driver: MarbleDriver): boolean {
    const bridgeArmAhead = () => sweeperCrossingZ(driver, WINDMILLS_BRIDGE_ARM, WINDMILLS_BRIDGE_X) > WINDMILLS_ARM_AHEAD_Z;
    const northArmPast = () => sweeperCrossingX(driver, WINDMILLS_NORTH_ARM, WINDMILLS_NORTH_PATH_Z) < WINDMILLS_ARM_PAST_X;
    return driver.follow(WINDMILLS_ALONG_THE_SOUTH) && collectGemAt(driver, WINDMILLS_CORNER_GEM) && driver.follow([WINDMILLS_BRIDGE_WAIT])
        && waitAt(driver, WINDMILLS_BRIDGE_WAIT, bridgeArmAhead) && driver.follow(WINDMILLS_ONTO_THE_BRIDGE) && collectGemAt(driver, WINDMILLS_ARM_GEM_REACH)
        && driver.follow(WINDMILLS_OFF_THE_BRIDGE) && waitAt(driver, WINDMILLS_NORTH_WAIT, northArmPast) && collectGemAt(driver, WINDMILLS_EDGE_GEM_REACH)
        && driver.follow(WINDMILLS_PAST_THE_NORTH_ARM) && driver.follow(WINDMILLS_TO_GOAL, () => driver.won);
}

import type {LoadGameName} from "./loadGame";

export const LoadPlace = {
    Spread: "spread",
    Together: "together",
} as const;

export type LoadPlace = typeof LoadPlace[keyof typeof LoadPlace];

export interface LineSpeed {
    readonly bytesPerSecond: number;
    readonly oneWayMs: number;
}

export interface LoadScenario {
    readonly game: LoadGameName;
    readonly players: number;
    readonly place: LoadPlace;
    readonly things: number;
    readonly relevancyRadiusUnits: number;
    readonly snapshotBudgetBytes: number;
    readonly snapshotsPerSecond: number;
    readonly ticksPerSecond: number;
    readonly tileChangesPerSecond?: number;
    readonly itemStepsPerPlayerPerSecond?: number;
    readonly sharedPlaces?: number;
    readonly line?: LineSpeed;
}

export const WALK_UNITS_PER_SECOND = 6;
export const SPREAD_HALF_SIZE_UNITS = 200;
export const TOGETHER_HALF_SIZE_UNITS = 8;
export const POSITION_STEP_UNITS = 1 / 32;

const SPOT_SEED_FACTOR = 7919;
const THING_SEED_OFFSET = 1_000_003;

export interface Spot {
    readonly x: number;
    readonly y: number;
}

export function halfSizeUnitsOf(place: LoadPlace): number {
    return place === LoadPlace.Spread ? SPREAD_HALF_SIZE_UNITS : TOGETHER_HALF_SIZE_UNITS;
}

export function playerSpotSeed(connectionId: number): number {
    return connectionId * SPOT_SEED_FACTOR;
}

export function thingSpotSeed(index: number): number {
    return THING_SEED_OFFSET + index * SPOT_SEED_FACTOR;
}

export function isWatcherAt(index: number, bots: number, watchers: number): boolean {
    return Math.floor((index + 1) * watchers / bots) > Math.floor(index * watchers / bots);
}

export function within(value: number, halfSizeUnits: number): number {
    return Math.min(Math.max(value, -halfSizeUnits), halfSizeUnits);
}

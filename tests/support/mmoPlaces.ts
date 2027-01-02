import type {World} from "../../src/engine/core";
import {JobsConfig, PipesConfig} from "../../demo/mmo/generated/resources";
import type {Spot} from "./mmoWalk";

const RACK = 0;
const TOWN_HEAPS = 1;
const CROSSING_HEAPS = 2;
const SMELTER = 3;
const BENCH = 4;
const BELOW_STATION_UNITS = 5;
const BELOW_RACK_UNITS = 3;
const CROSSING = 0;

export interface WorkSpots {
    readonly rack: Spot;
    readonly townHeaps: Spot;
    readonly crossingHeaps: Spot;
    readonly smelter: Spot;
    readonly bench: Spot;
    readonly crossing: Spot;
    readonly crate: Spot;
}

function below({x, y}: Spot, units: number): Spot {
    return {x, y: y + units};
}

export function workSpotsOf(world: World): WorkSpots {
    const {places} = world.resources.get(JobsConfig), {x, y, crateXUnits, crateYUnits} = world.resources.get(PipesConfig).works[CROSSING];
    return {rack: below(places[RACK], BELOW_RACK_UNITS), townHeaps: places[TOWN_HEAPS], crossingHeaps: places[CROSSING_HEAPS], smelter: below(places[SMELTER], BELOW_STATION_UNITS), bench: below(places[BENCH], BELOW_STATION_UNITS), crossing: {x, y}, crate: {x: x + crateXUnits, y: y + crateYUnits}};
}

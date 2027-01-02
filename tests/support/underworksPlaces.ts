import type {World} from "../../src/engine/core";
import {JobsConfig, PipesConfig} from "../../demo/underworks/generated/resources";
import type {Spot} from "./underworksWalk";

const RACK = 0;
const TOWN_HEAPS = 1;
const CROSSING_HEAPS = 2;
const BELOW_RACK_UNITS = 3;
const CROSSING = 0;

export interface WorkSpots {
    readonly rack: Spot;
    readonly townHeaps: Spot;
    readonly crossingHeaps: Spot;
    readonly crossing: Spot;
    readonly crate: Spot;
}

export function workSpotsOf(world: World): WorkSpots {
    const {places} = world.resources.get(JobsConfig), {x, y, crateXUnits, crateYUnits} = world.resources.get(PipesConfig).works[CROSSING];
    return {rack: {x: places[RACK].x, y: places[RACK].y + BELOW_RACK_UNITS}, townHeaps: places[TOWN_HEAPS], crossingHeaps: places[CROSSING_HEAPS], crossing: {x, y}, crate: {x: x + crateXUnits, y: y + crateYUnits}};
}

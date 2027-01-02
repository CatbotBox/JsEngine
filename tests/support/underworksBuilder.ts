import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {Vec} from "../../src/engine/math";
import {GhostOwner, localGhostOwnerOf, PredictionTick} from "../../src/engine/network";
import {LocalPosition, LocalToWorld} from "../../src/engine/translation";
import {JobsConfig, UnderworksConfig} from "../../demo/underworks/generated/resources";
import {HeapPlaces} from "../../demo/underworks/scripts/jobs/heapPlaces";
import {ToolPeg} from "../../demo/underworks/scripts/jobs/jobComponents";
import {jobNumberOf} from "../../demo/underworks/scripts/jobs/jobList";
import {builderPush} from "../../demo/underworks/scripts/pipes/bots/builderBot";
import type {SeenPipePlace, SpotToGo, WantedPipe} from "../../demo/underworks/scripts/pipes/bots/builderBot";
import {PipeHand, PipePart, PipePlace, PipeShape, PipeWork} from "../../demo/underworks/scripts/pipes/pipeComponents";
import type {PipeWorkStage} from "../../demo/underworks/scripts/pipes/pipeComponents";
import {laidPipeAt} from "../../demo/underworks/scripts/pipes/pipePlaces";
import type {ScriptedInput} from "./demoFrameHashScripts";
import {workerOf} from "./underworksGatherer";

export const BUILDER = "builder";
export const FIRST_GATE_PIPES: readonly WantedPipe[] = [
    {column: 2, row: 1, shape: PipeShape.Tee, turns: 2}, {column: 2, row: 0, shape: PipeShape.Bend, turns: 1}, {column: 3, row: 0, shape: PipeShape.Straight, turns: 1}, {column: 4, row: 0, shape: PipeShape.Straight, turns: 1},
    {column: 2, row: 2, shape: PipeShape.Bend, turns: 0}, {column: 3, row: 2, shape: PipeShape.Straight, turns: 1}, {column: 4, row: 2, shape: PipeShape.Straight, turns: 1},
];

const LEAST_PUSH = 0.38;
const NOWHERE: SpotToGo = {x: 0, y: 0};

export interface SeenPlace extends SeenPipePlace {
    readonly part: PipePart;
    readonly isLocked: boolean;
    readonly steamTick: number;
}

function handOf(world: World, owner: number): PipeHand | undefined {
    const query = new EntityQuery(world, [PipeHand, GhostOwner]);
    let found: PipeHand | undefined;
    query.stream({read: {hand: PipeHand, by: GhostOwner}}).forEach(({hand, by}) => {
        if (by.connectionId === owner) found = Object.assign(new PipeHand(), hand);
    });
    query.dispose();
    return found;
}

export function pipePlacesIn(world: World, handOrNone?: PipeHand): SeenPlace[] {
    const query = new EntityQuery(world, [PipePlace, LocalPosition]), places: SeenPlace[] = [];
    query.stream({read: {place: PipePlace, position: LocalPosition}}).forEach(({place, position}) => {
        const {shape, turns} = laidPipeAt(place, handOrNone);
        places.push({x: position.x, y: position.y, column: place.column, row: place.row, part: place.part, isLocked: place.isLocked, steamTick: place.steamTick, shape, turns});
    });
    query.dispose();
    return places;
}

export function pipeWorkIn(world: World): {readonly stage: PipeWorkStage, readonly pieces: number} & SpotToGo | undefined {
    const query = new EntityQuery(world, [PipeWork, LocalPosition]);
    let found: {readonly stage: PipeWorkStage, readonly pieces: number} & SpotToGo | undefined;
    query.stream({read: {work: PipeWork, position: LocalPosition}}).forEach(({work: {stage, pieces}, position: {x, y}}) => {
        found = {stage, pieces, x, y};
    });
    query.dispose();
    return found;
}

function pegOf(world: World): SpotToGo {
    const query = new EntityQuery(world, [ToolPeg, LocalToWorld]);
    let place = NOWHERE;
    query.stream({read: {peg: ToolPeg, at: LocalToWorld}}).forEach(({peg, at}) => {
        if (peg.job === BUILDER) place = {x: Vec.x(at.position), y: Vec.y(at.position)};
    });
    query.dispose();
    return place;
}

export function keysTowards(push: SpotToGo): readonly Key[] {
    return [push.x > LEAST_PUSH && Key.D, push.x < -LEAST_PUSH && Key.A, push.y > LEAST_PUSH && Key.S, push.y < -LEAST_PUSH && Key.W].filter(key => key !== false);
}

export function buildAStep(world: World, keys: ScriptedInput, wanted: readonly WantedPipe[] = FIRST_GATE_PIPES): void {
    const owner = localGhostOwnerOf(world), own = workerOf(world, owner), hand = handOf(world, owner);
    if (own === undefined || hand === undefined) return;
    const places = pipePlacesIn(world, hand), valve = places.find(({part}) => part === PipePart.Valve) ?? NOWHERE;
    const push = builderPush({tick: world.resources.get(PredictionTick).tick, x: own.x, y: own.y, bodyRadiusUnits: world.resources.get(UnderworksConfig).walk.bodyRadiusUnits, obstacles: world.resources.getOrCreate(HeapPlaces).all, hasWrench: own.job === jobNumberOf(world.resources.get(JobsConfig), BUILDER), peg: pegOf(world), chosen: hand.chosen, places, valve, wanted});
    keys.hold([...keysTowards(push), ...push.uses ? [Key.E] : [], ...push.changesShape ? [Key.R] : []]);
}

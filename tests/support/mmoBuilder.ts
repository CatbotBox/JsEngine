import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {Vec} from "../../src/engine/math";
import {GhostOwner, localGhostOwnerOf, PredictionTick} from "../../src/engine/network";
import {LocalPosition, LocalToWorld} from "../../src/engine/translation";
import {JobsConfig, MmoConfig} from "../../demo/mmo/generated/resources";
import {WorkSpots} from "../../demo/mmo/scripts/jobs/workSpots";
import {ToolPeg} from "../../demo/mmo/scripts/jobs/jobComponents";
import {jobNumberOf} from "../../demo/mmo/scripts/jobs/jobList";
import {builderPush} from "../../demo/mmo/scripts/pipes/bots/builderBot";
import type {SeenPipePlace, SpotToGo, WantedPipe} from "../../demo/mmo/scripts/pipes/bots/builderBot";
import {PipeHand, PipePart, PipePlace, PipeShape, PipeWork} from "../../demo/mmo/scripts/pipes/pipeComponents";
import type {PipeWorkStage} from "../../demo/mmo/scripts/pipes/pipeComponents";
import {laidPipeAt} from "../../demo/mmo/scripts/pipes/pipePlaces";
import type {ScriptedInput} from "./demoFrameHashScripts";
import {workerOf} from "./mmoGatherer";
import {keysTowards} from "./mmoWalk";

export const BUILDER = "builder";
export const CROSSING_PIPES: readonly WantedPipe[] = [
    {column: 2, row: 1, shape: PipeShape.Tee, turns: 2}, {column: 2, row: 0, shape: PipeShape.Bend, turns: 1}, {column: 3, row: 0, shape: PipeShape.Straight, turns: 1}, {column: 4, row: 0, shape: PipeShape.Straight, turns: 1},
    {column: 2, row: 2, shape: PipeShape.Bend, turns: 0}, {column: 3, row: 2, shape: PipeShape.Straight, turns: 1}, {column: 4, row: 2, shape: PipeShape.Straight, turns: 1},
];

export const CROSSING_WORK = 0;
export const GATE_WORK = 1;
export const GATE_PIPES: readonly WantedPipe[] = [
    {column: 2, row: 0, shape: PipeShape.Bend, turns: 2}, {column: 2, row: 1, shape: PipeShape.Bend, turns: 0}, {column: 3, row: 1, shape: PipeShape.Straight, turns: 1}, {column: 4, row: 1, shape: PipeShape.Straight, turns: 1},
    {column: 5, row: 1, shape: PipeShape.Bend, turns: 3}, {column: 5, row: 0, shape: PipeShape.Bend, turns: 1},
];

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

export function pipePlacesIn(world: World, handOrNone?: PipeHand, work: number = CROSSING_WORK): SeenPlace[] {
    const query = new EntityQuery(world, [PipePlace, LocalPosition]), places: SeenPlace[] = [];
    query.stream({read: {place: PipePlace, position: LocalPosition}}).forEach(({place, position}) => {
        if (place.work !== work) return;
        const {shape, turns} = laidPipeAt(place, handOrNone);
        places.push({x: position.x, y: position.y, column: place.column, row: place.row, part: place.part, isLocked: place.isLocked, steamTick: place.steamTick, shape, turns});
    });
    query.dispose();
    return places;
}

export function pipeWorkIn(world: World, wanted: number = CROSSING_WORK): {readonly stage: PipeWorkStage, readonly pieces: number} & SpotToGo | undefined {
    const query = new EntityQuery(world, [PipeWork, LocalPosition]);
    let found: {readonly stage: PipeWorkStage, readonly pieces: number} & SpotToGo | undefined;
    query.stream({read: {work: PipeWork, position: LocalPosition}}).forEach(({work: {work, stage, pieces}, position: {x, y}}) => {
        if (work === wanted) found = {stage, pieces, x, y};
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

export function buildAStep(world: World, keys: ScriptedInput, wanted: readonly WantedPipe[] = CROSSING_PIPES, work: number = CROSSING_WORK): void {
    const owner = localGhostOwnerOf(world), own = workerOf(world, owner), hand = handOf(world, owner);
    if (own === undefined || hand === undefined) return;
    const places = pipePlacesIn(world, hand, work), valve = places.find(({part}) => part === PipePart.Valve) ?? NOWHERE;
    const push = builderPush({tick: world.resources.get(PredictionTick).tick, x: own.x, y: own.y, bodyRadiusUnits: world.resources.get(MmoConfig).walk.bodyRadiusUnits, obstacles: world.resources.getOrCreate(WorkSpots).all, hasWrench: own.job === jobNumberOf(world.resources.get(JobsConfig), BUILDER), peg: pegOf(world), chosen: hand.chosen, places, valve, wanted});
    keys.hold([...keysTowards(push), ...push.uses ? [Key.E] : [], ...push.changesShape ? [Key.R] : []]);
}

import type {Entity, EntityManager, World} from "@jsengine/engine/core";
import {Interactor} from "@jsengine/engine/interaction";
import type {ScreensConfig} from "../../generated/resources";
import {JobsConfig} from "../../generated/resources";
import {ItemId} from "../belongings/itemNames";
import {belongingsOf} from "../belongings/ownBelongings";
import {Worker} from "../jobs/jobComponents";
import {jobOf} from "../jobs/jobList";
import {LAYS_PIPES} from "./layPipesSystem";
import {PipeHand, PipePart, PipePlace, PipeShape, PipeWork} from "./pipeComponents";
import {laidPipeAt} from "./pipePlaces";
import type {PipeWorkQuery} from "./pipePlaces";

const WORK_ROWS = {read: {work: PipeWork}};
const NO_PIECES = 0;

export interface BuilderWords {
    readonly shape: string;
    readonly isAtGap: boolean;
    readonly lacksPieces: boolean;
}

function shapeWord({straight, bend, tee}: ScreensConfig["shape"], shape: PipeShape): string {
    switch (shape) {
        case PipeShape.Bend:
            return bend;
        case PipeShape.Tee:
            return tee;
        case PipeShape.Straight:
        case PipeShape.End:
        case PipeShape.None:
            return straight;
    }
}

function piecesIn(works: PipeWorkQuery, number: number): number {
    let pieces = NO_PIECES;
    works.stream(WORK_ROWS).consume(({work}) => {
        if (work.work === number) ({pieces} = work);
    });
    return pieces;
}

export function builderWordsOf(world: World, entities: EntityManager, own: Entity, works: PipeWorkQuery, texts: ScreensConfig["shape"]): BuilderWords | undefined {
    const worker = entities.getComponent<Worker>(own, Worker), hand = entities.getComponent<PipeHand>(own, PipeHand);
    if (worker === undefined || hand === undefined || jobOf(world.resources.get(JobsConfig), worker.job)?.activity !== LAYS_PIPES) return undefined;
    const spot = entities.getComponent<Interactor>(own, Interactor)?.spot, place = spot === undefined ? undefined : entities.getComponent<PipePlace>(spot, PipePlace), isAtGap = place?.part === PipePart.Gap;
    const isEmpty = place !== undefined && isAtGap && laidPipeAt(place, hand).shape === PipeShape.None, pieces = belongingsOf(world, own)?.bag.countOf(ItemId.PipePiece) ?? NO_PIECES;
    return {shape: shapeWord(texts, hand.chosen), isAtGap, lacksPieces: isEmpty && pieces === NO_PIECES && piecesIn(works, place.work) === NO_PIECES};
}

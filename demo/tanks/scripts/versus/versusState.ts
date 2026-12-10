import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {NO_PHASE_END, NO_SLOT, VersusPhase} from "./versusComponents";
import type {VersusMatch} from "./versusComponents";

export const FIRST_ROUND = 0;

const NO_VOTES = 0;

export class TanksVersus extends Resource {
    public phase: VersusPhase = VersusPhase.Waiting;
    public round: Int = FIRST_ROUND;
    public phaseEndTick: Int = NO_PHASE_END;
    public roundWinner: Int = NO_SLOT;
    public matchWinner: Int = NO_SLOT;
    public rematchReady: Int = NO_VOTES;
    public rematchVoters: Int = NO_VOTES;
}

export function versusRoundOf(world: World): number {
    return world.resources.tryGet(TanksVersus)?.round ?? FIRST_ROUND;
}

export function versusPhaseOf(world: World): VersusPhase {
    return world.resources.tryGet(TanksVersus)?.phase ?? VersusPhase.Waiting;
}

export function resetVersus(versus: TanksVersus): void {
    versus.phase = VersusPhase.Waiting;
    versus.round = FIRST_ROUND;
    versus.phaseEndTick = NO_PHASE_END;
    versus.roundWinner = versus.matchWinner = NO_SLOT;
    versus.rematchReady = versus.rematchVoters = NO_VOTES;
}

export function showsVersus(match: Readonly<VersusMatch>, versus: Readonly<TanksVersus>): boolean {
    return match.phase === versus.phase && match.round === versus.round && match.phaseEndTick === versus.phaseEndTick && match.roundWinner === versus.roundWinner
        && match.matchWinner === versus.matchWinner && match.rematchReady === versus.rematchReady && match.rematchVoters === versus.rematchVoters;
}

export function copyVersus(match: VersusMatch, versus: Readonly<TanksVersus>): void {
    match.phase = versus.phase;
    match.round = versus.round;
    match.phaseEndTick = versus.phaseEndTick;
    match.roundWinner = versus.roundWinner;
    match.matchWinner = versus.matchWinner;
    match.rematchReady = versus.rematchReady;
    match.rematchVoters = versus.rematchVoters;
}

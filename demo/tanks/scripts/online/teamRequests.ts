import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {TanksRun, TanksRunOptions} from "../../generated/config";
import {ModeChoice} from "./onlineComponents";

export type HostedMode = typeof ModeChoice.Coop | typeof ModeChoice.Versus | typeof ModeChoice.Survival;

export const NO_RETRY_PRESSES = 0;

const NEXT_PRESS = 1;

export class TanksTeamRequests extends Resource {
    public hostMode: HostedMode = ModeChoice.Coop;
    public retryPresses = NO_RETRY_PRESSES;
}

export function teamRequestsOf(world: World): TanksTeamRequests {
    return world.resources.getOrCreate(TanksTeamRequests);
}

export function requestTeamRetry(world: World): void {
    teamRequestsOf(world).retryPresses += NEXT_PRESS;
}

export function hostsSurvival(world: World): boolean {
    return world.resources.tryGet(TanksRunOptions)?.run === TanksRun.Survival;
}

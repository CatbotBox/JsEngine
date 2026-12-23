import {coopSessionOf, isHostingCoop} from "@jsengine/engine/coop";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {TanksRun, TanksRunOptions} from "../../generated/config";
import {ModeChoice} from "./onlineComponents";

export const HostedMode = {
    Coop: "coop",
    Versus: "versus",
} as const;

export const NO_RETRY_PRESSES = 0;

const NEXT_PRESS = 1;

export class TanksTeamRequests extends Resource {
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

export function hostedModeChoiceOf(world: World): ModeChoice {
    if (!isHostingCoop(world)) return ModeChoice.Any;
    if (coopSessionOf(world).hostedMode === HostedMode.Versus) return ModeChoice.Versus;
    return hostsSurvival(world) ? ModeChoice.Survival : ModeChoice.Coop;
}

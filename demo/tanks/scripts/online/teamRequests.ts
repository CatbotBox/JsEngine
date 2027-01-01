import {choosesCoopMode, CoopRole, coopSessionOf} from "@jsengine/engine/coop";
import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {TanksRun, TanksRunOptions} from "../../generated/resources";
import {ModeChoice} from "./onlineComponents";

export const HostedMode = {
    Coop: "coop",
    Versus: "versus",
    Survival: "survival",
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

export function choosesSurvival(world: World): boolean {
    return world.resources.tryGet(TanksRunOptions)?.run === TanksRun.Survival;
}

export function hostedModeChoiceOf(world: World): ModeChoice {
    if (!choosesCoopMode(world)) return ModeChoice.Any;
    const {role, hostedMode} = coopSessionOf(world);
    if (hostedMode === HostedMode.Versus) return ModeChoice.Versus;
    const survives = role === CoopRole.Matched ? hostedMode === HostedMode.Survival : choosesSurvival(world);
    return survives ? ModeChoice.Survival : ModeChoice.Coop;
}

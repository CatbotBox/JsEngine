import type {World} from "../../core/world";
import {onlinePlayerNameOf} from "../../online/onlinePlayer";
import {ANY_HOSTED_MODE, CoopSession, findCoopMatch, NO_MATCH_CODE} from "../coopSession";
import {isMatchMode, MATCH_QUERY_PARAMETER, matchCodeFrom, MatchRefusal} from "./matchProtocol";
import type {MatchAnswer} from "./matchRequests";
import {QuickPlayOffer} from "./quickPlayOffer";

function refusedWith(refusal: MatchRefusal): Promise<MatchAnswer> {
    return Promise.resolve(refusal);
}

export function quickPlay(world: World, mode: string = ANY_HOSTED_MODE): void {
    if (!isMatchMode(mode)) throw new Error(`quickPlay(${JSON.stringify(mode)}): a mode is at most 24 small letters, digits and hyphens`);
    findCoopMatch(world, () => world.resources.tryGet(QuickPlayOffer)?.find(mode, onlinePlayerNameOf(world)) ?? refusedWith(MatchRefusal.Failed));
}

export function joinMatch(world: World, typedCode: string): void {
    const code = matchCodeFrom(typedCode);
    findCoopMatch(world, () => {
        if (code === undefined) return refusedWith(MatchRefusal.Ended);
        return world.resources.tryGet(QuickPlayOffer)?.join(code, onlinePlayerNameOf(world)) ?? refusedWith(MatchRefusal.Failed);
    });
}

export function joinOpenedMatch(world: World): void {
    const opened = world.resources.tryGet(QuickPlayOffer)?.takeOpenedMatch();
    if (opened !== undefined) joinMatch(world, opened);
}

export function matchCodeOf(world: World): string {
    return world.resources.tryGet(CoopSession)?.matchCode ?? NO_MATCH_CODE;
}

export function inviteLinkOf(world: World): string | undefined {
    const matchCode = matchCodeOf(world), site = world.platform.site;
    return site === undefined || matchCode === NO_MATCH_CODE ? undefined : `${site.folderUrl}?${MATCH_QUERY_PARAMETER}=${matchCode}`;
}

import {NetworkCloseReason} from "../network/networkCloseReason";
import type {NetworkClient} from "../network/networkClient";
import {formatHudText} from "../ui/text/hudText";
import {CoopRole, NO_JOIN_ADDRESS, NO_JOIN_PORT} from "./coopSession";
import type {CoopNotice, CoopSession} from "./coopSession";
import type {CoopSettings} from "./coopSettings";
import {MatchRefusal} from "./quickPlay/matchProtocol";

const OFFERS_QUICK_PLAY = true;
const REFUSALS_OFFERING_QUICK_PLAY: readonly MatchRefusal[] = [MatchRefusal.Full, MatchRefusal.Ended];

export function shownCoopAddress(settings: CoopSettings, session: CoopSession): string {
    if (session.role === CoopRole.Hosting) return settings.ownServerAddress;
    return session.address === NO_JOIN_ADDRESS ? settings.unknownAddress : session.address;
}

function joinFailureTemplate(settings: CoopSettings, client: NetworkClient): string {
    if (client.rejectReason !== undefined) return settings.versionMismatch;
    switch (client.closeReason) {
        case NetworkCloseReason.Refused:
            return settings.refused;
        case NetworkCloseReason.TimedOut:
            return settings.timedOut;
        case NetworkCloseReason.ClosedByPeer:
            return settings.closedByHost;
        default:
            return settings.failed;
    }
}

export function matchRefusalNotice(settings: CoopSettings, refusal: MatchRefusal): CoopNotice {
    return {heading: settings.joinFailedHeading, message: settings.match[refusal], offersQuickPlay: REFUSALS_OFFERING_QUICK_PLAY.includes(refusal)};
}

function matchJoinFailureOf(client: NetworkClient): MatchRefusal {
    if (client.rejectReason !== undefined) return MatchRefusal.Outdated;
    return client.closeReason === NetworkCloseReason.ClosedByPeer ? MatchRefusal.Ended : MatchRefusal.Failed;
}

export function joinFailureNotice(settings: CoopSettings, session: CoopSession, client: NetworkClient): CoopNotice {
    if (session.role === CoopRole.Matched) return matchRefusalNotice(settings, matchJoinFailureOf(client));
    const port = session.port === NO_JOIN_PORT ? settings.defaultPort : session.port;
    const values = {address: shownCoopAddress(settings, session), port, detail: client.closeDetail};
    const heading = session.role === CoopRole.Hosting ? settings.hostFailedHeading : settings.joinFailedHeading;
    return {heading, message: formatHudText(joinFailureTemplate(settings, client), values)};
}

export function lostConnectionNotice(settings: CoopSettings, session: CoopSession, client: NetworkClient): CoopNotice {
    const heading = settings.disconnectedHeading, wasEnded = client.closeReason === NetworkCloseReason.ClosedByPeer, matched = session.role === CoopRole.Matched;
    if (!wasEnded) return {heading, message: formatHudText(matched ? settings.match.connectionLost : settings.connectionLost, {detail: client.closeDetail})};
    return matched ? {heading, message: settings.match.endedInPlay, offersQuickPlay: OFFERS_QUICK_PLAY} : {heading, message: settings.hostEnded};
}

export function hostFailureNotice(settings: CoopSettings, failure: string): CoopNotice {
    return {heading: settings.hostFailedHeading, message: failure};
}

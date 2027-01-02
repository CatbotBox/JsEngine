import {NetworkCloseReason} from "../network/networkCloseReason";
import type {NetworkClient} from "../network/networkClient";
import {NetworkRejectReason} from "../network/networkMessages";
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

function isOtherVersion(reasonOrNone: NetworkRejectReason | undefined): boolean {
    switch (reasonOrNone) {
        case NetworkRejectReason.ProtocolMismatch:
        case NetworkRejectReason.ReplicationMismatch:
        case NetworkRejectReason.InputCommandMismatch:
            return true;
        default:
            return false;
    }
}

function wordsOfServer(client: NetworkClient): string | undefined {
    return client.rejectReason === undefined || isOtherVersion(client.rejectReason) ? undefined : client.closeDetail;
}

function joinFailureTemplate(settings: CoopSettings, client: NetworkClient): string {
    if (isOtherVersion(client.rejectReason)) return settings.versionMismatch;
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
    if (isOtherVersion(client.rejectReason)) return MatchRefusal.Outdated;
    if (client.rejectReason === NetworkRejectReason.ServerFull) return MatchRefusal.Full;
    return client.closeReason === NetworkCloseReason.ClosedByPeer ? MatchRefusal.Ended : MatchRefusal.Failed;
}

export function joinFailureNotice(settings: CoopSettings, session: CoopSession, client: NetworkClient): CoopNotice {
    if (session.role === CoopRole.Matched) return matchRefusalNotice(settings, matchJoinFailureOf(client));
    const port = session.port === NO_JOIN_PORT ? settings.defaultPort : session.port;
    const values = {address: shownCoopAddress(settings, session), port, detail: client.closeDetail};
    const heading = session.role === CoopRole.Hosting ? settings.hostFailedHeading : settings.joinFailedHeading;
    return {heading, message: wordsOfServer(client) ?? formatHudText(joinFailureTemplate(settings, client), values)};
}

export function lostConnectionNotice(settings: CoopSettings, session: CoopSession, client: NetworkClient): CoopNotice {
    const words = wordsOfServer(client);
    if (words !== undefined) return {heading: settings.disconnectedHeading, message: words};
    const heading = settings.disconnectedHeading, wasEnded = client.closeReason === NetworkCloseReason.ClosedByPeer, matched = session.role === CoopRole.Matched;
    if (matched) return {heading, message: wasEnded ? settings.match.endedInPlay : settings.match.connectionLost, offersQuickPlay: OFFERS_QUICK_PLAY};
    return {heading, message: wasEnded ? settings.hostEnded : formatHudText(settings.connectionLost, {detail: client.closeDetail})};
}

export function hostFailureNotice(settings: CoopSettings, failure: string): CoopNotice {
    return {heading: settings.hostFailedHeading, message: failure};
}

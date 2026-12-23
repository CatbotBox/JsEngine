import {NetworkCloseReason} from "../network/networkCloseReason";
import type {NetworkClient} from "../network/networkClient";
import {formatHudText} from "../ui/text/hudText";
import {CoopRole, NO_JOIN_ADDRESS, NO_JOIN_PORT} from "./coopSession";
import type {CoopNotice, CoopSession} from "./coopSession";
import type {CoopSettings} from "./coopSettings";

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

export function joinFailureNotice(settings: CoopSettings, session: CoopSession, client: NetworkClient): CoopNotice {
    const port = session.port === NO_JOIN_PORT ? settings.defaultPort : session.port;
    const values = {address: shownCoopAddress(settings, session), port, detail: client.closeDetail};
    const heading = session.role === CoopRole.Hosting ? settings.hostFailedHeading : settings.joinFailedHeading;
    return {heading, message: formatHudText(joinFailureTemplate(settings, client), values)};
}

export function lostConnectionNotice(settings: CoopSettings, client: NetworkClient): CoopNotice {
    const hostEnded = client.closeReason === NetworkCloseReason.ClosedByPeer;
    return {heading: settings.disconnectedHeading, message: hostEnded ? settings.hostEnded : formatHudText(settings.connectionLost, {detail: client.closeDetail})};
}

export function hostFailureNotice(settings: CoopSettings, failure: string): CoopNotice {
    return {heading: settings.hostFailedHeading, message: failure};
}

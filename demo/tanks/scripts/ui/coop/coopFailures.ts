import {NetworkCloseReason} from "@jsengine/engine/network";
import type {NetworkClient} from "@jsengine/engine/network";
import {formatHudText} from "@jsengine/engine/ui";
import type {CoopMenuConfig, CoopNoticeTexts} from "../../../generated/config";
import {TanksCoopRole} from "./coopSession";
import type {TanksCoopNotice, TanksCoopSession} from "./coopSession";

const UNKNOWN_PORT = 0;
const NO_ADDRESS = "";

export function shownCoopAddress(menu: CoopMenuConfig, session: TanksCoopSession): string {
    if (session.role === TanksCoopRole.Hosting) return menu.ownServerAddress;
    return session.address === NO_ADDRESS ? menu.unknownAddress : session.address;
}

function joinFailureTemplate(notices: CoopNoticeTexts, client: NetworkClient): string {
    if (client.rejectReason !== undefined) return notices.versionMismatch;
    switch (client.closeReason) {
        case NetworkCloseReason.Refused:
            return notices.refused;
        case NetworkCloseReason.TimedOut:
            return notices.timedOut;
        case NetworkCloseReason.ClosedByPeer:
            return notices.closedByHost;
        default:
            return notices.failed;
    }
}

export function joinFailureNotice(menu: CoopMenuConfig, session: TanksCoopSession, client: NetworkClient): TanksCoopNotice {
    const notices = menu.notices;
    const port = session.port === UNKNOWN_PORT ? menu.defaultPort : session.port;
    const values = {address: shownCoopAddress(menu, session), port, detail: client.closeDetail};
    const heading = session.role === TanksCoopRole.Hosting ? notices.hostFailedHeading : notices.joinFailedHeading;
    return {heading, message: formatHudText(joinFailureTemplate(notices, client), values)};
}

export function lostConnectionNotice(menu: CoopMenuConfig, client: NetworkClient): TanksCoopNotice {
    const notices = menu.notices;
    const hostEnded = client.closeReason === NetworkCloseReason.ClosedByPeer;
    return {heading: notices.disconnectedHeading, message: hostEnded ? notices.hostEnded : formatHudText(notices.connectionLost, {detail: client.closeDetail})};
}

export function hostFailureNotice(menu: CoopMenuConfig, failure: string): TanksCoopNotice {
    return {heading: menu.notices.hostFailedHeading, message: failure};
}

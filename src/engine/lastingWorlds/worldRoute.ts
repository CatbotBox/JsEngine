import {SiteRequests} from "../online/siteRequests";
import type {PlatformSite} from "../platform/platform";
import {lastingWorldOfferFrom, lastingWorldPath, lastingWorldPlayPath} from "./lastingWorldProtocol";

export const RouteAnswerKind = {
    Open: "open",
    Closed: "closed",
    Full: "full",
    NoWorld: "noWorld",
} as const;

export type RouteAnswerKind = typeof RouteAnswerKind[keyof typeof RouteAnswerKind];

export interface RouteAnswer {
    readonly kind: RouteAnswerKind;
    readonly versionOrNone: string | undefined;
}

export interface WorldRoute {
    readonly url: string;
    ask(): Promise<RouteAnswer>;
}

const ASK_TIMEOUT_MS = 8000;
const NOT_FOUND_STATUS = 404;
const NO_VERSION = undefined;

export function fixedRoute(url: string): WorldRoute {
    return {url, ask: async () => ({kind: RouteAnswerKind.Open, versionOrNone: NO_VERSION})};
}

export function siteRoute(site: PlatformSite | undefined): WorldRoute | undefined {
    const requests = SiteRequests.of(site, ASK_TIMEOUT_MS);
    if (requests === undefined) return undefined;
    return {
        url: requests.socketUrl(lastingWorldPlayPath(requests.game)),
        ask: async () => {
            const answer = await requests.ask(lastingWorldPath(requests.game));
            if (answer?.status === NOT_FOUND_STATUS) return {kind: RouteAnswerKind.NoWorld, versionOrNone: NO_VERSION};
            const offer = answer?.ok === true ? lastingWorldOfferFrom(answer.data) : undefined;
            if (offer === undefined) return {kind: RouteAnswerKind.Closed, versionOrNone: NO_VERSION};
            const kind = !offer.isOpen ? RouteAnswerKind.Closed : offer.isFull ? RouteAnswerKind.Full : RouteAnswerKind.Open;
            return {kind, versionOrNone: offer.isOpen ? offer.version : NO_VERSION};
        },
    };
}

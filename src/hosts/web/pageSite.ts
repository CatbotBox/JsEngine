import {MATCH_QUERY_PARAMETER} from "../../engine/coop/quickPlay/matchProtocol";
import type {PlatformSite} from "../../engine/platform/platform";

export interface PageSiteScope {
    readonly location?: {readonly href: string};
    fetch(url: string, init?: RequestInit): Promise<Response>;
}

const WEB_PROTOCOLS: readonly string[] = ["http:", "https:"];
const SAME_FOLDER = ".";

export function pageSiteOf(scope: PageSiteScope): PlatformSite | undefined {
    if (scope.location === undefined) return undefined;
    const script = new URL(scope.location.href);
    if (!WEB_PROTOCOLS.includes(script.protocol)) return undefined;
    const {origin, pathname} = new URL(SAME_FOLDER, script);
    return {folderUrl: origin + pathname, request: (url, init) => scope.fetch(url, init)};
}

export function siteOpenedWith(site: PlatformSite | undefined, query: string): PlatformSite | undefined {
    const openedMatchOrNull = new URLSearchParams(query).get(MATCH_QUERY_PARAMETER);
    return site === undefined || !openedMatchOrNull ? site : {...site, openedMatchOrNone: openedMatchOrNull};
}

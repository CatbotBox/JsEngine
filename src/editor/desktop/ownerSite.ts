import {isOpenedByAddress, pageWithOwnerKey} from "./ownerKey";
import {LOOPBACK_HOSTNAMES} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import type {SiteResponder} from "./projectShareListener";

export interface OwnerSite {
    readonly server: Pick<ProjectServer, "handles" | "handle" | "ownerKey">;
    readonly respondToSite: SiteResponder;
    readonly isEditorPage: (pathname: string) => boolean;
}

export function ownerSiteResponder({server, respondToSite, isEditorPage}: OwnerSite): SiteResponder {
    return async request => {
        const url = new URL(request.url);
        if (server.handles(url)) return await server.handle(request);
        const page = await respondToSite(request);
        return isOpenedByAddress(request) && LOOPBACK_HOSTNAMES.includes(url.hostname) && isEditorPage(url.pathname) ? await pageWithOwnerKey(page, server.ownerKey) : page;
    };
}

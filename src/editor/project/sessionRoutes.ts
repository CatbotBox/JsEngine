import {PROJECT_SESSION_ROUTE} from "./collabProtocol";
import {projectApiUrl} from "./projectServerApi";

const HTTP_SCHEME = "http:";
const HTTPS_SCHEME = "https:";
const WS_SCHEME = "ws:";
const WSS_SCHEME = "wss:";

export function projectSessionRoute(projectId: string): string {
    return projectApiUrl(`${encodeURIComponent(projectId)}/${PROJECT_SESSION_ROUTE}`);
}

export function webSocketSessionUrl(origin: string, projectId: string): string | undefined {
    const url = new URL(projectSessionRoute(projectId), origin);
    if (url.protocol === HTTP_SCHEME) url.protocol = WS_SCHEME;
    else if (url.protocol === HTTPS_SCHEME) url.protocol = WSS_SCHEME;
    else return undefined;
    return url.href;
}

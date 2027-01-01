import type {SiteResponder} from "../../editor/desktop";
import {IN_PAGE_PROJECTS_FOLDER} from "../../editor/project/inPageProjects";
import {IN_PAGE_ENGINE_FILE} from "../inPage/inPageProjectFileNames";
import {siteHostsIn} from "../online/matches/pageOrigin";
import {projectSlug} from "../projectLayout";
import {editorAppFolder} from "../projectSites";

const PAGE_SCHEMES: readonly string[] = ["https", "http"];
const CONTENT_SECURITY_POLICY = "Content-Security-Policy";
const EXACT_HOST = /^[\w.-]+(:\d+)?$/;
const ANY_ORIGIN = "*";
const VARY = "Vary";
const FORWARDED_HOST = "X-Forwarded-Host";

export const EDITOR_SITE_FOLDER = `/${projectSlug(editorAppFolder())}/`;

const ENGINE_ADDRESS = `${EDITOR_SITE_FOLDER}${IN_PAGE_PROJECTS_FOLDER}/${IN_PAGE_ENGINE_FILE}`;

export function editorContentPolicy(siteHosts: readonly string[]): string {
    const ownFolder = siteHosts.filter(host => EXACT_HOST.test(host)).flatMap(host => PAGE_SCHEMES.map(scheme => `${scheme}://${host}${EDITOR_SITE_FOLDER}`)).join(" ");
    return [
        "default-src 'none'",
        `script-src ${ownFolder} blob: 'unsafe-inline'`,
        `worker-src ${ownFolder} data:`,
        `connect-src ${ownFolder}`,
        `style-src ${ownFolder} 'unsafe-inline'`,
        `img-src ${ownFolder} blob: data:`,
        `media-src ${ownFolder} blob: data:`,
        `font-src ${ownFolder} data:`,
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ].join("; ");
}

export function withEditorFolderHeaders(respond: SiteResponder): SiteResponder {
    return async request => {
        const response = await respond(request), {pathname} = new URL(request.url);
        if (!pathname.startsWith(EDITOR_SITE_FOLDER)) return response;
        response.headers.set(CONTENT_SECURITY_POLICY, editorContentPolicy(siteHostsIn(request.headers)));
        response.headers.append(VARY, FORWARDED_HOST);
        if (pathname === ENGINE_ADDRESS) response.headers.set("Access-Control-Allow-Origin", ANY_ORIGIN);
        return response;
    };
}

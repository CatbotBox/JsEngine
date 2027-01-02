import {IN_PAGE_PROJECTS_FOLDER} from "../../editor/project/inPageProjects";
import {IN_PAGE_ENGINE_FILE} from "../inPage/inPageProjectFileNames";
import {projectSlug} from "../projectLayout";
import {editorAppFolder} from "../projectSites";
import type {SiteHeadersSetter} from "./builtSiteResponder";

const PAGE_SCHEMES: readonly string[] = ["https", "http"];
const CONTENT_SECURITY_POLICY = "Content-Security-Policy";
const ENGINE_READERS = "Access-Control-Allow-Origin";
const EXACT_HOST = /^[\w.-]+(:\d+)?$/;
const ANY_ORIGIN = "*";
const HOST = "Host";
const WHOLE_SITE: readonly string[] = ["'self'"];

export const EDITOR_FOLDER_ON_SITE = `${projectSlug(editorAppFolder())}/`;
export const EDITOR_SITE_FOLDER = `/${EDITOR_FOLDER_ON_SITE}`;

const ENGINE_ON_SITE = `${EDITOR_FOLDER_ON_SITE}${IN_PAGE_PROJECTS_FOLDER}/${IN_PAGE_ENGINE_FILE}`;

function policyAllowing(sources: readonly string[]): string {
    const ownFiles = sources.join(" ");
    return [
        "default-src 'none'",
        `script-src ${ownFiles} blob: 'unsafe-inline'`,
        `worker-src ${ownFiles} data:`,
        `connect-src ${ownFiles}`,
        `style-src ${ownFiles} 'unsafe-inline'`,
        `img-src ${ownFiles} blob: data:`,
        `media-src ${ownFiles} blob: data:`,
        `font-src ${ownFiles} data:`,
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ].join("; ");
}

function editorFolderAt(addresses: readonly string[]): readonly string[] {
    return addresses.map(address => address + EDITOR_SITE_FOLDER);
}

function addressesIn(headers: Headers): readonly string[] {
    const host = headers.get(HOST) ?? "";
    return EXACT_HOST.test(host) ? PAGE_SCHEMES.map(scheme => `${scheme}://${host}`) : [];
}

export function editorFolderHeaders(publicAddresses: readonly string[]): SiteHeadersSetter {
    return (headers, sitePath, request) => {
        if (!sitePath.startsWith(EDITOR_FOLDER_ON_SITE)) return;
        headers.set(CONTENT_SECURITY_POLICY, policyAllowing(editorFolderAt(publicAddresses.length > 0 ? publicAddresses : addressesIn(request.headers))));
        if (sitePath === ENGINE_ON_SITE) headers.set(ENGINE_READERS, ANY_ORIGIN);
    };
}

export function staticEditorFolderHeaders(publicAddresses: readonly string[]): string {
    const sources = publicAddresses.length > 0 ? editorFolderAt(publicAddresses) : WHOLE_SITE;
    return [`${EDITOR_SITE_FOLDER}*`, `  ${CONTENT_SECURITY_POLICY}: ${policyAllowing(sources)}`, `/${ENGINE_ON_SITE}`, `  ${ENGINE_READERS}: ${ANY_ORIGIN}`, ""].join("\n");
}

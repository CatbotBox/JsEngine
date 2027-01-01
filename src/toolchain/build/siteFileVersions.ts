import {readFileSync} from "fs";
import {join, posix} from "path";
import {QUERY_OR_FRAGMENT} from "../../hosts/desktop/webDistFiles";
import {FILE_VERSIONS_ELEMENT_ID, versionedUrl} from "../../hosts/web/fileVersions";
import type {FileVersions} from "../../hosts/web/fileVersions";
import {fileVersionOf} from "../fileVersion";
import {PAGE_RESOURCE_REFERENCE, sitePathOf} from "./pageReferences";
import {withHeadLines} from "./projectPage";

export interface VersionedGamePage {
    readonly name: string;
    readonly siteFolder: string;
    readonly bootstrap: string;
    readonly filesItAsksFor: readonly string[];
}

const STYLESHEET_EXTENSION = ".css";
const BOOTSTRAP_NOT_LOADED_HANDLER = "document.body.textContent='This page is out of date. Reload it.'";
const CLOSING_QUOTE = "\"";

export function fileVersionsIn(folder: string, paths: readonly string[]): FileVersions {
    return Object.fromEntries([...paths].sort().map(path => [path, fileVersionOf(readFileSync(join(folder, path)))]));
}

function withVersionedReferences(html: string, {siteFolder, bootstrap}: VersionedGamePage, versions: FileVersions): string {
    return html.replace(PAGE_RESOURCE_REFERENCE, (tagStart: string, reference: string) => {
        const file = posix.relative(siteFolder, sitePathOf(reference, siteFolder)), isBootstrap = file === bootstrap;
        if (!(isBootstrap || file.endsWith(STYLESHEET_EXTENSION)) || QUERY_OR_FRAGMENT.test(reference)) return tagStart;
        const versioned = tagStart.slice(0, -(reference.length + CLOSING_QUOTE.length)) + versionedUrl(reference, versions[file]) + CLOSING_QUOTE;
        return isBootstrap ? `${versioned} onerror="${BOOTSTRAP_NOT_LOADED_HANDLER}"` : versioned;
    });
}

export function pageWithFileVersions(html: string, page: VersionedGamePage, versions: FileVersions): string {
    const asked = Object.fromEntries(page.filesItAsksFor.map(file => [file, versions[file]]));
    const lines = `    <script type="application/json" id="${FILE_VERSIONS_ELEMENT_ID}">${JSON.stringify(asked)}</script>\n`;
    return withHeadLines(withVersionedReferences(html, page, versions), page.name, lines);
}

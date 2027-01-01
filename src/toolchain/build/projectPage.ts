import {join} from "path";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {CliError} from "../cliArguments";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {repoRelative, SOURCE_ROOT} from "../repoPaths";

export interface ProjectPageFields {
    readonly title: string;
    readonly defaultBackend: RenderBackendKind | undefined;
    readonly script: string;
    readonly stylesheet: string;
    readonly isolationScript: string;
    readonly favicon: string;
}

export const PROJECT_PAGE_TEMPLATE = join(SOURCE_ROOT, "hosts", "web", "projectPage.html");

export const AUTOSTART_HEAD = join(SOURCE_ROOT, "hosts", "web", "autostartHead.html");
const HEAD_END = "</head>";
const TEMPLATE_FIELD = /\{\{(\w+)\}\}/g;
const HTML_SPECIAL_CHARACTERS = /[&<>"']/g;
const HTML_ESCAPES: ReadonlyMap<string, string> = new Map([["&", "&amp;"], ["<", "&lt;"], [">", "&gt;"], ["\"", "&quot;"], ["'", "&#39;"]]);
const PAGE_DEFAULT_BACKEND_UNSET = "";

function escapeHtml(text: string): string {
    return text.replace(HTML_SPECIAL_CHARACTERS, character => HTML_ESCAPES.get(character)!);
}

export function fillProjectPage(template: string, fields: ProjectPageFields): string {
    const values: ReadonlyMap<string, string> = new Map([
        ["title", fields.title],
        ["defaultBackend", fields.defaultBackend ?? PAGE_DEFAULT_BACKEND_UNSET],
        ["script", fields.script],
        ["stylesheet", fields.stylesheet],
        ["isolationScript", fields.isolationScript],
        ["favicon", fields.favicon],
    ]);
    return filledHtml(template, values, PROJECT_PAGE_TEMPLATE);
}

export function filledHtml(template: string, values: ReadonlyMap<string, string>, templateFile: string): string {
    return template.replace(TEMPLATE_FIELD, (token, name: string) => {
        const value = values.get(name);
        if (value === undefined) throw new CliError(`${repoRelative(templateFile)} names ${token}, which the web build does not fill`);
        return escapeHtml(value);
    });
}

export function withHeadLines(html: string, pageName: string, lines: string): string {
    const headEnd = html.toLowerCase().indexOf(HEAD_END);
    if (headEnd < 0) throw new CliError(`${pageName} has no ${HEAD_END}, where the web build adds lines of its own`);
    return html.slice(0, headEnd) + lines + html.slice(headEnd);
}

export function withAutostartHead(html: string, pageName: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string {
    return withHeadLines(html, pageName, fileSystem.readText(AUTOSTART_HEAD));
}

export function projectPageHtml(fields: ProjectPageFields, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string {
    return fillProjectPage(fileSystem.readText(PROJECT_PAGE_TEMPLATE), fields);
}

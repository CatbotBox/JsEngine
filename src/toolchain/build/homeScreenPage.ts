import {join} from "path";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {SOURCE_ROOT} from "../repoPaths";
import {HOME_SCREEN_MANIFEST_FILE} from "./homeScreenApp";
import {APPLE_TOUCH_ICON_FILE} from "./homeScreenIcons";
import {filledHtml, withHeadLines} from "./projectPage";

export const HOME_SCREEN_HEAD = join(SOURCE_ROOT, "hosts", "web", "homeScreenHead.html");

const VIEWPORT_TAG = /<meta\s(?:[^>]*\s)?name\s*=\s*(?:"viewport"|'viewport'|viewport(?=[\s/>]))[^>]*>/i;
const CONTENT_ATTRIBUTE = /\scontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const VIEWPORT_FIT = /\bviewport-fit\s*=/i;
const COVER_THE_SCREEN = "viewport-fit=cover";
const DEFAULT_VIEWPORT = "width=device-width, initial-scale=1";

function viewportTag(content: string): string {
    return `<meta name="viewport" content="${content}, ${COVER_THE_SCREEN}">`;
}

function viewportContentOf(tag: string): string {
    const [, doubleQuoted, singleQuoted, unquoted] = CONTENT_ATTRIBUTE.exec(tag) ?? [];
    const content = (doubleQuoted ?? singleQuoted ?? unquoted ?? "").trim();
    return content.length === 0 ? DEFAULT_VIEWPORT : content;
}

function withCoveringViewport(html: string, pageName: string): string {
    const tag = VIEWPORT_TAG.exec(html)?.[0];
    if (tag === undefined) return withHeadLines(html, pageName, `    ${viewportTag(DEFAULT_VIEWPORT)}\n`);
    return VIEWPORT_FIT.test(tag) ? html : html.replace(tag, () => viewportTag(viewportContentOf(tag)));
}

export function withHomeScreenHead(html: string, pageName: string, projectName: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string {
    const values: ReadonlyMap<string, string> = new Map([
        ["manifest", HOME_SCREEN_MANIFEST_FILE],
        ["touchIcon", APPLE_TOUCH_ICON_FILE],
        ["name", projectName],
    ]);
    return withHeadLines(withCoveringViewport(html, pageName), pageName, filledHtml(fileSystem.readText(HOME_SCREEN_HEAD), values, HOME_SCREEN_HEAD));
}

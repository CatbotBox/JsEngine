import {readFileSync} from "fs";
import {join} from "path";
import {DOCS_FOLDER, isPublicDocsFile, isPublicDocsPath} from "./docsFiles";

export const MENU_FILE = "assets/pages.asset.json";
export const PAGE_FILE_SUFFIX = ".md";

const MENU_TYPE = "DocsMenu";
const ADDRESS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

export interface DocsMenuPage {
    readonly address: string;
    readonly title: string;
    readonly file: string;
}

export interface DocsMenuSection {
    readonly title: string;
    readonly pages: readonly DocsMenuPage[];
}

export interface DocsMenu {
    readonly docsFolder: string;
    readonly sections: readonly DocsMenuSection[];
}

interface MenuFilePage {
    readonly address?: unknown;
    readonly title?: unknown;
    readonly text?: {readonly path?: unknown} | null;
}

interface MenuFileSection {
    readonly title?: unknown;
    readonly pages?: readonly MenuFilePage[];
}

interface MenuFile {
    readonly type?: unknown;
    readonly fields?: {readonly sections?: readonly MenuFileSection[]};
}

function fail(problem: string): never {
    throw new Error(`${MENU_FILE}: ${problem}`);
}

function titleOf({title}: {readonly title?: unknown}, owner: string): string {
    return typeof title === "string" && title.trim() !== "" ? title : fail(`${owner} needs a title`);
}

function addressOf({address}: MenuFilePage): string {
    return typeof address === "string" && ADDRESS.test(address) ? address : fail(`the address ${JSON.stringify(address)} is not made of small letters, digits and - between /`);
}

function shownPageOf(docsFolder: string, page: MenuFilePage): DocsMenuPage | undefined {
    const address = addressOf(page);
    const title = titleOf(page, address);
    if (page.text === null) return undefined;
    const file = page.text?.path;
    if (typeof file !== "string") return fail(`the text of ${address} is neither null nor {"path": "..."}`);
    if (!isPublicDocsPath(docsFolder, file)) fail(`${address} shows ${file}, which is private or outside the documentation`);
    if (file !== address + PAGE_FILE_SUFFIX) fail(`${address} shows ${file}; its file is ${address + PAGE_FILE_SUFFIX}`);
    if (!isPublicDocsFile(docsFolder, file)) fail(`${address} shows ${file}, which does not exist`);
    return {address, title, file};
}

function checkUniqueAddresses(sections: readonly MenuFileSection[]): void {
    const seen = new Set<string>();
    for (const address of sections.flatMap(section => (section.pages ?? []).map(addressOf))) {
        if (seen.has(address)) fail(`${address} is listed twice`);
        seen.add(address);
    }
}

export function readDocsMenu(docsFolder: string = DOCS_FOLDER): DocsMenu {
    const file = JSON.parse(readFileSync(join(docsFolder, MENU_FILE), "utf8")) as MenuFile;
    const sections = file.fields?.sections;
    if (file.type !== MENU_TYPE || !Array.isArray(sections)) return fail(`this is not a ${MENU_TYPE} with sections`);
    checkUniqueAddresses(sections);
    const shown = sections.map((section: MenuFileSection) => ({
        title: titleOf(section, "every section"),
        pages: (section.pages ?? []).flatMap(page => shownPageOf(docsFolder, page) ?? []),
    }));
    return {docsFolder, sections: shown.filter(section => section.pages.length > 0)};
}

export function shownPages(menu: DocsMenu): readonly DocsMenuPage[] {
    return menu.sections.flatMap(section => section.pages);
}

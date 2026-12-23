import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import {gzipSync} from "zlib";
import {pathInside} from "./docsFiles";
import {everyPage, INDEX_PAGE, readDocsContent} from "./docsPages";
import {docsProblems} from "./linkCheck";
import {searchEntriesOf} from "../../docs/scripts/text/searchEntries";
import {HTML_SUFFIX, SCRIPT_FILE, SitePages, STYLE_FILE} from "./siteHtml";
import {siteScript, siteStyle} from "./siteScriptBundle";

export const SEARCH_FILE = "search.json";
export const SITE_FILES_FILE = "site-files.json";

const REPOSITORY_FOLDER = resolve(__dirname, "..", "..");
export const DEFAULT_OUTPUT_FOLDER = join(REPOSITORY_FOLDER, "dist", "docs");
export const DEFAULT_INTERACTIVE_FOLDER_NAME = "play";
const FONTS_FOLDER = join(REPOSITORY_FOLDER, "docs", "assets", "fonts");
const BUILT_FONTS_FOLDER = "fonts";
const OUTPUT_OPTION = "--out";
const BYTES_PER_KIB = 1024;

export interface DocsSiteOptions {
    readonly outputFolder: string;
    readonly interactiveFolderName?: string;
    readonly docsFolder?: string;
}

export interface DocsSite {
    readonly outputFolder: string;
    readonly files: readonly string[];
}

function repositoryUrl(): string {
    const {repository} = JSON.parse(readFileSync(join(REPOSITORY_FOLDER, "package.json"), "utf8")) as {readonly repository?: string};
    if (repository === undefined) throw new Error("package.json names no repository to link source files to");
    return repository;
}

function writeSiteFile(outputFolder: string, file: string, text: string): void {
    const path = join(outputFolder, file);
    mkdirSync(dirname(path), {recursive: true});
    writeFileSync(path, text);
}

function copySiteFile(source: string, outputFolder: string, file: string): void {
    const path = join(outputFolder, file);
    mkdirSync(dirname(path), {recursive: true});
    copyFileSync(source, path);
}

function removeFilesOfLastBuild(outputFolder: string): void {
    const list = join(outputFolder, SITE_FILES_FILE);
    if (!existsSync(list)) return;
    for (const file of JSON.parse(readFileSync(list, "utf8")) as readonly string[]) {
        const path = join(outputFolder, file);
        if (pathInside(outputFolder, path) !== undefined) rmSync(path, {force: true});
    }
}

export function buildDocsSite({outputFolder, interactiveFolderName = DEFAULT_INTERACTIVE_FOLDER_NAME, docsFolder}: DocsSiteOptions): DocsSite {
    const content = readDocsContent(docsFolder);
    const problems = docsProblems(content);
    if (problems.length > 0) throw new Error(`the documentation has problems:\n${problems.join("\n")}`);

    const pages = everyPage(content);
    const site = new SitePages(content, {interactiveFolderName, repositoryUrl: repositoryUrl()});
    const rendered = pages.map(page => ({file: page.address + HTML_SUFFIX, ...site.rendered(page)}));
    const texts = new Map([
        ...rendered.map(({file, html}): [string, string] => [file, html]),
        [STYLE_FILE, siteStyle()],
        [SCRIPT_FILE, siteScript()],
        [SEARCH_FILE, JSON.stringify(content.pages.flatMap(searchEntriesOf))],
    ]);
    const images = [...new Set(rendered.flatMap(({imageFiles}) => imageFiles))];
    const copies = new Map([
        ...images.map((image): [string, string] => [image, join(content.menu.docsFolder, image)]),
        ...readdirSync(FONTS_FOLDER).map((font): [string, string] => [`${BUILT_FONTS_FOLDER}/${font}`, join(FONTS_FOLDER, font)]),
    ]);
    const files = [...texts.keys(), ...copies.keys()].sort();
    const inInteractiveFolder = files.find(file => file.split("/")[0] === interactiveFolderName);
    if (inInteractiveFolder !== undefined) throw new Error(`${inInteractiveFolder} would be written into the folder of the interactive version`);

    removeFilesOfLastBuild(outputFolder);
    for (const [file, text] of texts) writeSiteFile(outputFolder, file, text);
    for (const [file, source] of copies) copySiteFile(source, outputFolder, file);
    writeSiteFile(outputFolder, SITE_FILES_FILE, JSON.stringify(files));
    return {outputFolder, files};
}

function kibibytes(bytes: number): string {
    return `${(bytes / BYTES_PER_KIB).toFixed(1)} KiB`;
}

function sizeLine(label: string, contents: readonly Buffer[]): string {
    const total = contents.reduce((sum, content) => sum + content.length, 0);
    const compressed = contents.reduce((sum, content) => sum + gzipSync(content).length, 0);
    return `${label}: ${kibibytes(total)}, ${kibibytes(compressed)} compressed`;
}

export function printSizes({outputFolder, files}: DocsSite): void {
    const contentOf = (file: string) => readFileSync(join(outputFolder, file));
    const isPage = (file: string) => file.endsWith(HTML_SUFFIX) && file !== INDEX_PAGE.address + HTML_SUFFIX;
    console.log(sizeLine(`${files.length} files`, files.map(contentOf)));
    for (const page of files.filter(isPage)) console.log(sizeLine(`${page} with style and script`, [page, STYLE_FILE, SCRIPT_FILE].map(contentOf)));
    console.log(sizeLine("search index", [contentOf(SEARCH_FILE)]));
}

function main(): void {
    const option = process.argv.indexOf(OUTPUT_OPTION);
    const chosenFolder = option < 0 ? DEFAULT_OUTPUT_FOLDER : process.argv[option + 1];
    if (chosenFolder === undefined) throw new Error(`${OUTPUT_OPTION} needs a folder`);
    const site = buildDocsSite({outputFolder: resolve(chosenFolder)});
    console.log(`the documentation is in ${site.outputFolder}`);
    printSizes(site);
}

if (require.main === module) main();

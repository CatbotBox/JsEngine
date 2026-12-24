import {readFileSync, writeFileSync} from "fs";
import {join} from "path";
import {parseMarkdown} from "../../src/engine/markdown";
import {everyPage, readDocsContent} from "./docsPages";
import {codeMarkerOf} from "../../docs/scripts/text/codeMarker";
import {markedCode, staleCodeMarkers} from "./pageMarkers";

const CHECK_FLAG = "--check";
const MARKER_LINE = /^<!--\s*(code:.*?)\s*-->\s*$/;
const FENCE_LINE = /^(`{3,})(.*)$/;
const FENCE_RUNS = /^ {0,3}(`{3,})/gm;
const SHORTEST_FENCE = "```";

export interface StalePage {
    readonly file: string;
    readonly codeFiles: readonly string[];
}

function fenceAround(code: string): string {
    return [...code.matchAll(FENCE_RUNS)].reduce((fence, [, run]) => run.length >= fence.length ? `${run}\`` : fence, SHORTEST_FENCE);
}

function closingFenceIndex(lines: readonly string[], openingIndex: number): number {
    const fence = FENCE_LINE.exec(lines[openingIndex])![1];
    const closing = new RegExp(`^ {0,3}\`{${fence.length},}\\s*$`);
    return lines.findIndex((line, index) => index > openingIndex && closing.test(line));
}

export function withMarkedCode(docsFolder: string, source: string): string {
    const lines = source.split("\n");
    const synced: string[] = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];
        const marker = MARKER_LINE.exec(line)?.[1];
        const opening = FENCE_LINE.exec(lines[index + 1] ?? "");
        if (marker !== undefined && opening !== null) {
            const code = markedCode(docsFolder, codeMarkerOf(marker)!);
            const fence = fenceAround(code);
            synced.push(line, fence + opening[2], code, fence);
            index = closingFenceIndex(lines, index + 1);
        } else if (FENCE_LINE.test(line)) {
            const end = closingFenceIndex(lines, index);
            synced.push(...lines.slice(index, end + 1));
            index = end;
        } else {
            synced.push(line);
        }
    }
    const text = synced.join("\n");
    const [unfilled] = staleCodeMarkers(docsFolder, parseMarkdown(text));
    if (unfilled !== undefined) throw new Error(`the code marker of ${unfilled.file} is not alone on the line directly above a code fence`);
    return text;
}

export function stalePages(docsFolder?: string): readonly StalePage[] {
    const content = readDocsContent(docsFolder);
    return everyPage(content).flatMap(({file, blocks}) => {
        const codeFiles = staleCodeMarkers(content.menu.docsFolder, blocks).map(marker => marker.file);
        return codeFiles.length === 0 ? [] : [{file, codeFiles}];
    });
}

export function syncPages(docsFolder?: string): readonly string[] {
    const content = readDocsContent(docsFolder);
    return stalePages(docsFolder).map(({file}) => {
        const path = join(content.menu.docsFolder, file);
        writeFileSync(path, withMarkedCode(content.menu.docsFolder, readFileSync(path, "utf8")));
        return file;
    });
}

function main(): void {
    if (!process.argv.includes(CHECK_FLAG)) {
        const synced = syncPages();
        console.log(synced.length === 0 ? "every code fence is up to date" : `updated ${synced.join(", ")}`);
        return;
    }
    const stale = stalePages();
    for (const {file, codeFiles} of stale) console.error(`${file}: the code from ${codeFiles.join(", ")} is out of date; run bun run docs:sync`);
    if (stale.length > 0) process.exitCode = 1;
}

if (require.main === module) main();

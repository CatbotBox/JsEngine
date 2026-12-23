import {readdirSync, readFileSync} from "fs";
import {extname, join, posix} from "path";
import type {MarkdownBlock} from "../../src/engine/markdown";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {exampleMarkerOf, isExampleMarker} from "../../docs/scripts/text/exampleMarker";
import type {ExampleMarker} from "../../docs/scripts/text/exampleMarker";
import {isPublicDocsFile} from "./docsFiles";
import {withInnerBlocks} from "./docsPages";
import {changeableFieldsOfClass, declarationText} from "./sourceDeclarations";

const CODE_MARKER = /^code:\s*(\S.*)$/s;
const NAME_SEPARATOR = /\s*,\s*/;
const TYPESCRIPT_EXTENSION = ".ts";
const JSON_EXTENSION = ".json";
const LIST_OF_NUMBERS = /\[\s*-?[\d.]+(?:,\s*-?[\d.]+)*\s*\]/g;
const LINE_BREAK_WITH_INDENTATION = /\s+/g;
const JSON_INDENTATION_SPACES = 2;
const LINE_BREAKS = /\r\n/g;
const FINAL_LINE_BREAKS = /\n+$/;
const FOLDERS_WITHOUT_SCRIPTS: ReadonlySet<string> = new Set(["generated", "node_modules", ".jsengine"]);

export {exampleMarkerOf} from "../../docs/scripts/text/exampleMarker";

export interface CodeMarker {
    readonly file: string;
    readonly part: string | undefined;
}

export function codeMarkerOf(commentText: string): CodeMarker | undefined {
    const target = CODE_MARKER.exec(commentText)?.[1].trim();
    if (target === undefined) return undefined;
    const partStart = target.indexOf("#");
    return partStart < 0 ? {file: target, part: undefined} : {file: target.slice(0, partStart), part: target.slice(partStart + 1)};
}

function jsonPart(file: string, text: string, pointer: string): string {
    if (!pointer.startsWith("/")) throw new Error(`${file}#${pointer}: a part of a JSON file is written #/key/0/key`);
    const keys = pointer.slice(1).split("/").map(key => key.replaceAll("~1", "/").replaceAll("~0", "~"));
    let value: unknown = JSON.parse(text);
    for (const key of keys) {
        const isPresent = typeof value === "object" && value !== null && Object.hasOwn(value, key);
        if (!isPresent) throw new Error(`${file} has nothing at ${pointer} (no "${key}")`);
        value = (value as Record<string, unknown>)[key];
    }
    return JSON.stringify(value, null, JSON_INDENTATION_SPACES).replace(LIST_OF_NUMBERS, list => list.replace(LINE_BREAK_WITH_INDENTATION, "").replaceAll(",", ", "));
}

function declarationsPart(file: string, text: string, names: string): string {
    return names.split(NAME_SEPARATOR).map(name => {
        const declaration = declarationText(file, text, name);
        if (declaration === undefined) throw new Error(`${file} declares no ${name} at its top level`);
        return declaration;
    }).join("\n\n");
}

export function markedCode(docsFolder: string, {file, part}: CodeMarker): string {
    if (!isPublicDocsFile(docsFolder, file)) throw new Error(`the code marker names ${file}, which is not a public file of the documentation`);
    const text = readFileSync(join(docsFolder, file), "utf8").replace(LINE_BREAKS, "\n");
    if (part === undefined) return text.replace(FINAL_LINE_BREAKS, "");
    switch (extname(file)) {
        case TYPESCRIPT_EXTENSION: return declarationsPart(file, text, part);
        case JSON_EXTENSION: return jsonPart(file, text, part);
        default: throw new Error(`${file}#${part}: only ${TYPESCRIPT_EXTENSION} and ${JSON_EXTENSION} files have named parts`);
    }
}

function scriptFilesUnder(folder: string): readonly string[] {
    return readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
        const full = join(folder, entry.name);
        if (entry.isDirectory()) return FOLDERS_WITHOUT_SCRIPTS.has(entry.name) ? [] : scriptFilesUnder(full);
        return entry.name.endsWith(TYPESCRIPT_EXTENSION) ? [full] : [];
    });
}

function exampleProblems(docsFolder: string, {folder, fields}: ExampleMarker): readonly string[] {
    if (!isPublicDocsFile(docsFolder, posix.join(folder, PROJECT_MANIFEST_FILE))) return [`the example ${folder} has no ${PROJECT_MANIFEST_FILE}`];
    const files = scriptFilesUnder(join(docsFolder, folder));
    return fields.flatMap(({component, field}) => {
        const fieldsOfComponent = files.flatMap(file => changeableFieldsOfClass(file, readFileSync(file, "utf8"), component) ?? []);
        return fieldsOfComponent.includes(field) ? [] : [`the example ${folder} has no field ${component}.${field} that can be changed`];
    });
}

function problemsOf(check: () => readonly string[]): readonly string[] {
    try {
        return check();
    } catch (error) {
        return [(error as Error).message];
    }
}

function markerProblemsAt(docsFolder: string, comment: string, next: MarkdownBlock | undefined): readonly string[] {
    return problemsOf(() => {
        const code = codeMarkerOf(comment);
        if (code !== undefined) {
            if (next?.kind !== "code") return [`the code marker of ${code.file} is not directly before a code fence`];
            markedCode(docsFolder, code);
        }
        const example = exampleMarkerOf(comment);
        if (example === undefined) return [];
        const isBeforePlainImage = next?.kind === "image" && next.link === undefined;
        return [...isBeforePlainImage ? [] : [`the example marker of ${example.folder} is not directly before an image without a link`], ...exampleProblems(docsFolder, example)];
    });
}

export function markerProblems(docsFolder: string, blocks: readonly MarkdownBlock[]): readonly string[] {
    const atTopLevel = new Set(blocks);
    const nested = withInnerBlocks(blocks).filter(block => !atTopLevel.has(block));
    const nestedMarkers = nested.filter(block => block.kind === "comment" && (CODE_MARKER.test(block.text) || isExampleMarker(block.text)));
    return [
        ...blocks.flatMap((block, index) => block.kind === "comment" ? markerProblemsAt(docsFolder, block.text, blocks[index + 1]) : []),
        ...nestedMarkers.map(() => "a marker stands inside a list or a quote; put it at the top level of the page"),
    ];
}

export function staleCodeMarkers(docsFolder: string, blocks: readonly MarkdownBlock[]): readonly CodeMarker[] {
    return blocks.flatMap((block, index) => {
        const marker = block.kind === "comment" ? codeMarkerOf(block.text) : undefined;
        if (marker === undefined) return [];
        const next = blocks[index + 1];
        return next?.kind === "code" && next.text === markedCode(docsFolder, marker) ? [] : [marker];
    });
}

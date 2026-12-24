import {readFileSync} from "fs";
import {extname, join} from "path";
import {SPRITE_ANIMATION_FILE_SUFFIX} from "../../src/engine/animation";
import type {MarkdownBlock, MarkdownCode, MarkdownSpan} from "../../src/engine/markdown";
import {isClipSetting, needsLeastAboveZero} from "../../docs/scripts/live/clipValues";
import {writtenColour} from "../../docs/scripts/live/liveColour";
import {codeMarkerOf} from "../../docs/scripts/text/codeMarker";
import type {CodeMarker} from "../../docs/scripts/text/codeMarker";
import {CLIP_OWNER, exampleMarkerOf, liveNameText, pageWorldMarkerOf} from "../../docs/scripts/text/exampleMarker";
import type {ExampleMarker, LiveName} from "../../docs/scripts/text/exampleMarker";
import {liveCodeValues} from "../../docs/scripts/text/liveCode";
import {isLiveComment, liveSpansOf} from "../../docs/scripts/text/liveSentence";
import {scopeOfCode} from "../../docs/scripts/text/valueScope";
import type {ShownClip} from "../../docs/scripts/text/valueScope";
import {isPublicDocsFile} from "./docsFiles";
import {ownSpansOf, withInnerBlocks} from "./docsPages";
import {ExampleValues} from "./exampleValues";
import {declarationText} from "./sourceDeclarations";

const NAME_SEPARATOR = /\s*,\s*/;
const TYPESCRIPT_EXTENSION = ".ts";
const JSON_EXTENSION = ".json";
const LIST_OF_NUMBERS = /\[\s*-?[\d.]+(?:,\s*-?[\d.]+)*\s*\]/g;
const LINE_BREAK_WITH_INDENTATION = /\s+/g;
const JSON_INDENTATION_SPACES = 2;
const LINE_BREAKS = /\r\n/g;
const FINAL_LINE_BREAKS = /\n+$/;
const SECTION_LEVEL = 2;
const FOLDER_SEPARATOR = "/";

interface SectionCode {
    readonly marker: CodeMarker;
    readonly code: MarkdownCode;
}

type JsonObject = Readonly<Record<string, unknown>>;

function isJsonObject(value: unknown): value is JsonObject {
    return typeof value === "object" && value !== null;
}

function jsonValueAt(file: string, root: unknown, pointer: string): unknown {
    if (!pointer.startsWith("/")) throw new Error(`${file}#${pointer}: a part of a JSON file is written #/key/0/key`);
    const keys = pointer.slice(1).split("/").map(key => key.replaceAll("~1", "/").replaceAll("~0", "~"));
    return keys.reduce<unknown>((value, key) => {
        if (!isJsonObject(value) || !Object.hasOwn(value, key)) throw new Error(`${file} has nothing at ${pointer} (no "${key}")`);
        return value[key];
    }, root);
}

function withOnlyKeys(file: string, value: unknown, keys: readonly string[]): unknown {
    if (keys.length === 0) return value;
    if (!isJsonObject(value) || Array.isArray(value)) throw new Error(`the code marker of ${file} picks keys, but the code is not a JSON object`);
    return Object.fromEntries(keys.map(key => {
        if (!Object.hasOwn(value, key)) throw new Error(`the code of ${file} has no key "${key}"`);
        return [key, value[key]];
    }));
}

function jsonCode(text: string, {file, part, keys}: CodeMarker): string {
    const root: unknown = JSON.parse(text);
    const shown = withOnlyKeys(file, part === undefined ? root : jsonValueAt(file, root, part), keys);
    return JSON.stringify(shown, null, JSON_INDENTATION_SPACES).replace(LIST_OF_NUMBERS, list => list.replace(LINE_BREAK_WITH_INDENTATION, "").replaceAll(",", ", "));
}

function declarationsPart(file: string, text: string, names: string): string {
    return names.split(NAME_SEPARATOR).map(name => {
        const declaration = declarationText(file, text, name);
        if (declaration === undefined) throw new Error(`${file} declares no ${name} at its top level`);
        return declaration;
    }).join("\n\n");
}

export function markedCode(docsFolder: string, marker: CodeMarker): string {
    const {file, part, keys} = marker, extension = extname(file);
    if (!isPublicDocsFile(docsFolder, file)) throw new Error(`the code marker names ${file}, which is not a public file of the documentation`);
    if (keys.length > 0 && extension !== JSON_EXTENSION) throw new Error(`the code marker of ${file} picks keys, but only ${JSON_EXTENSION} files have them`);
    const text = readFileSync(join(docsFolder, file), "utf8").replace(LINE_BREAKS, "\n");
    if (part === undefined && keys.length === 0) return text.replace(FINAL_LINE_BREAKS, "");
    if (extension === JSON_EXTENSION) return jsonCode(text, marker);
    if (extension === TYPESCRIPT_EXTENSION) return declarationsPart(file, text, part!);
    throw new Error(`${file}#${part}: only ${TYPESCRIPT_EXTENSION} and ${JSON_EXTENSION} files have named parts`);
}

function problemsOf(check: () => readonly string[]): readonly string[] {
    try {
        return check();
    } catch (error) {
        return [(error as Error).message];
    }
}

function numberIn(text: string): number {
    return writtenColour(text) ?? Number(text);
}

function isSameValue(one: string, other: string): boolean {
    return one === other || numberIn(one) === numberIn(other);
}

function isMarker(block: MarkdownBlock): boolean {
    return block.kind === "comment" && (codeMarkerOf(block.text) !== undefined || exampleMarkerOf(block.text) !== undefined || pageWorldMarkerOf(block.text) !== undefined);
}

class PageMarkers {
    private readonly _values = new Map<ExampleMarker, ExampleValues>();
    private readonly _examples: readonly (ExampleMarker | undefined)[];

    public constructor(private readonly docsFolder: string, private readonly blocks: readonly MarkdownBlock[]) {
        this._examples = blocks.map(block => {
            try {
                return block.kind === "comment" ? exampleMarkerOf(block.text) : undefined;
            } catch {
                return undefined;
            }
        });
    }

    public problems(): readonly string[] {
        return this.blocks.flatMap((block, index) => [
            ...block.kind === "comment" ? problemsOf(() => this.commentProblems(block.text, index)) : [],
            ...withInnerBlocks([block]).flatMap(ownSpansOf).flatMap((span, at, spans) => problemsOf(() => this.sentenceProblems(spans[at - 1], span, index))),
            ...withInnerBlocks([block]).slice(1).flatMap(inner => problemsOf(() => isMarker(inner) ? ["a marker stands inside a list or a quote; put it at the top level of the page"] : [])),
        ]);
    }

    private commentProblems(comment: string, index: number): readonly string[] {
        if (isLiveComment(comment)) return [`the comment "${comment}" stands outside a sentence`];
        const code = codeMarkerOf(comment), example = exampleMarkerOf(comment), pageWorld = pageWorldMarkerOf(comment);
        if (code !== undefined) return this.codeProblems(code, index);
        if (pageWorld !== undefined) return this.worldProblems(pageWorld);
        return example === undefined ? [] : this.exampleProblems(example, index);
    }

    private codeProblems(code: CodeMarker, index: number): readonly string[] {
        const next = this.blocks[index + 1];
        if (next?.kind !== "code") return [`the code marker of ${code.file} is not directly before a code fence`];
        const filled = {...next, text: markedCode(this.docsFolder, code)}, shown = liveCodeValues(next.language, filled.text, code.live).map(({name}) => name);
        const world = this.worldAt(index);
        return code.live.flatMap(name => {
            if (!shown.includes(name)) return [`the code of ${code.file} shows no value for ${liveNameText(name)}`];
            return world === undefined ? [this.missingWorld(liveNameText(name))] : this.fieldProblems(world, name, {marker: code, code: filled});
        });
    }

    private exampleProblems(example: ExampleMarker, index: number): readonly string[] {
        const next = this.blocks[index + 1];
        const isBeforePlainImage = next?.kind === "image" && next.link === undefined;
        return [
            ...isBeforePlainImage ? [] : [`the example marker of ${example.folder} is not directly before an image without a link`],
            ...this.worldProblems(example),
        ];
    }

    private worldProblems(world: ExampleMarker): readonly string[] {
        return problemsOf(() => {
            this.valuesIn(world);
            return [];
        });
    }

    private sentenceProblems(before: MarkdownSpan | undefined, comment: MarkdownSpan, index: number): readonly string[] {
        if (comment.kind !== "comment" || !isLiveComment(comment.text)) return [];
        const live = liveSpansOf([...before === undefined ? [] : [before], comment]).at(-1);
        if (live?.kind !== "value" && live?.kind !== "press") return [`nothing that can be changed or pressed stands directly before the comment "${comment.text}"`];
        const world = this.worldAt(index);
        if (world === undefined) return [this.missingWorld(comment.text)];
        if (live.kind === "press") return this.valuesIn(world).hasAction(live.action) ? [] : [`the example ${world.folder} has no action ${live.action}`];
        const shown = this.codeOfSection(live.name, index), missing = this.fieldProblems(world, live.name, shown);
        if (missing.length > 0) return missing;
        const codeValue = shown === undefined ? undefined : this.valueIn(shown, live.name);
        const values = codeValue === undefined ? this.valuesIn(world).valuesOf(live.name) : [codeValue];
        const isTrue = values.length > 0 && values.every(value => isSameValue(value, live.text));
        return isTrue ? [] : [`the page says ${liveNameText(live.name)} is ${live.text}, but in the example it is ${values.join(" and ") || "unknown"}`];
    }

    private missingWorld(live: string): string {
        return `"${live}" has no example in its section`;
    }

    private fieldProblems(world: ExampleMarker, name: LiveName, shown: SectionCode | undefined): readonly string[] {
        if (name.owner === CLIP_OWNER) return this.clipProblems(world, name, shown === undefined ? undefined : scopeOfCode(shown.marker, shown.code, name).clip);
        return this.valuesIn(world).hasField(name) ? [] : [`the example ${world.folder} has no field ${liveNameText(name)} that can be changed`];
    }

    private clipProblems({folder}: ExampleMarker, name: LiveName, clip: ShownClip | undefined): readonly string[] {
        const {path, least = 0} = name, text = liveNameText(name);
        if (clip === undefined) return [`${text} needs code in its section that shows a clip of a ${SPRITE_ANIMATION_FILE_SUFFIX} file with its name`];
        if (!clip.file.startsWith(folder + FOLDER_SEPARATOR)) return [`${clip.file} is not a file of the example ${folder}`];
        if (!isClipSetting(path)) return [`a clip has no value ${text} that can be changed`];
        return needsLeastAboveZero(path) && least <= 0 ? [`${text} must stay above 0; write ${text}>=1`] : [];
    }

    private valueIn({code: {language, text}}: SectionCode, name: LiveName): string | undefined {
        const [value] = liveCodeValues(language, text, [name]);
        return value === undefined ? undefined : text.slice(value.start, value.end);
    }

    private codeOfSection(name: LiveName, index: number): SectionCode | undefined {
        const [start, end] = this.sectionAround(index);
        for (let at = start; at < end; at++) {
            const block = this.blocks[at], next = this.blocks[at + 1];
            const marker = block.kind === "comment" ? codeMarkerOf(block.text) : undefined;
            if (marker === undefined || next?.kind !== "code" || !marker.live.some(live => liveNameText(live) === liveNameText(name))) continue;
            const shown = {marker, code: {...next, text: markedCode(this.docsFolder, marker)}};
            if (this.valueIn(shown, name) !== undefined) return shown;
        }
        return undefined;
    }

    private worldAt(index: number): ExampleMarker | undefined {
        const [start, end] = this.sectionAround(index);
        const isExample = (example: ExampleMarker | undefined) => example !== undefined;
        return this._examples.slice(start, index).findLast(isExample) ?? this._examples.slice(index, end).find(isExample);
    }

    private sectionAround(index: number): readonly [start: number, end: number] {
        const startsSection = (block: MarkdownBlock) => block.kind === "heading" && block.level <= SECTION_LEVEL;
        const start = this.blocks.findLastIndex((block, at) => at <= index && startsSection(block));
        const end = this.blocks.findIndex((block, at) => at > index && startsSection(block));
        return [Math.max(start, 0), end < 0 ? this.blocks.length : end];
    }

    private valuesIn(world: ExampleMarker): ExampleValues {
        let values = this._values.get(world);
        if (values === undefined) this._values.set(world, values = new ExampleValues(this.docsFolder, world));
        return values;
    }
}

export function markerProblems(docsFolder: string, blocks: readonly MarkdownBlock[]): readonly string[] {
    return new PageMarkers(docsFolder, blocks).problems();
}

export function staleCodeMarkers(docsFolder: string, blocks: readonly MarkdownBlock[]): readonly CodeMarker[] {
    return blocks.flatMap((block, index) => {
        const marker = block.kind === "comment" ? codeMarkerOf(block.text) : undefined;
        if (marker === undefined) return [];
        const next = blocks[index + 1];
        return next?.kind === "code" && next.text === markedCode(docsFolder, marker) ? [] : [marker];
    });
}

import type {MarkdownBlock, MarkdownImage} from "@jsengine/engine/markdown";
import {codeMarkerOf} from "../text/codeMarker";
import {exampleMarkerOf, liveNameText, pageWorldMarkerOf} from "../text/exampleMarker";
import type {ExampleMarker, LiveName} from "../text/exampleMarker";
import {ownersInCode} from "../text/liveCode";

export interface PageWorld {
    readonly marker: ExampleMarker;
    readonly image: MarkdownImage | undefined;
    readonly block: number;
    readonly belongsToPage: boolean;
    readonly heading: string;
}

const SECTION_LEVEL = 2;
const PAGE_START = 0;
const NO_HEADING = "";

export function startsSection(block: MarkdownBlock): boolean {
    return block.kind === "heading" && block.level <= SECTION_LEVEL;
}

function sectionAround(blocks: readonly MarkdownBlock[], index: number): readonly [start: number, end: number] {
    const start = blocks.findLastIndex((block, at) => at <= index && startsSection(block));
    const end = blocks.findIndex((block, at) => at > index && startsSection(block));
    return [Math.max(start, PAGE_START), end < 0 ? blocks.length : end];
}

export function pageWorldsOf(blocks: readonly MarkdownBlock[], allowsPageScenes: boolean): readonly PageWorld[] {
    let heading = NO_HEADING;
    return blocks.flatMap((image, block): readonly PageWorld[] => {
        if (image.kind === "heading" && startsSection(image)) heading = image.id;
        const ofPage = image.kind === "comment" && allowsPageScenes ? pageWorldMarkerOf(image.text) : undefined;
        if (ofPage !== undefined) return [{marker: ofPage, image: undefined, block, belongsToPage: true, heading}];
        const before = blocks[block - 1];
        const marker = image.kind === "image" && before?.kind === "comment" ? exampleMarkerOf(before.text) : undefined;
        return marker === undefined ? [] : [{marker, image: image as MarkdownImage, block, belongsToPage: allowsPageScenes && marker.pageScene !== undefined, heading}];
    });
}

export function worldNear(blocks: readonly MarkdownBlock[], worlds: readonly PageWorld[], index: number): number {
    const ofPage = worlds.findIndex(({belongsToPage, image}) => belongsToPage && image !== undefined);
    if (ofPage >= 0) return ofPage;
    const [start, end] = sectionAround(blocks, index);
    const above = worlds.findLastIndex(({block, image}) => image !== undefined && block >= start && block <= index);
    return above >= 0 ? above : worlds.findIndex(({block, image}) => image !== undefined && block > index && block < end);
}

export function worldForNames(blocks: readonly MarkdownBlock[], worlds: readonly PageWorld[], index: number): number {
    const near = worldNear(blocks, worlds, index);
    return near >= 0 ? near : worlds.findLastIndex(({block, image}) => image !== undefined && block < index);
}

export function scopeOfCode(language: string, code: string, {owner}: LiveName): readonly string[] {
    const owners = ownersInCode(language, code);
    return owners.length === 0 ? [owner] : owners;
}

export function scopeNear(blocks: readonly MarkdownBlock[], index: number, name: LiveName): readonly string[] {
    const [start, end] = sectionAround(blocks, index), wanted = liveNameText(name);
    for (let at = start + 1; at < end; at++) {
        const code = blocks[at], before = blocks[at - 1];
        const marker = code.kind === "code" && before.kind === "comment" ? codeMarkerOf(before.text) : undefined;
        if (code.kind === "code" && marker?.live.some(live => liveNameText(live) === wanted) === true) return scopeOfCode(code.language, code.text, name);
    }
    return [name.owner];
}

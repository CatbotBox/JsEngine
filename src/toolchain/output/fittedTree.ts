import {textTreeLines} from "../projectData/textTree";
import type {TextNode} from "../projectData/textTree";
import {clippedText, countText} from "./textLimits";

export interface TreeLimits {
    readonly lines: number;
    readonly characters: number;
    readonly lineCharacters: number;
}

export const TREE_LIMITS: TreeLimits = {lines: 100, characters: 4000, lineCharacters: 1500};

const NO_LINES = 0;
const ONE_LEVEL = 1;
const MIN_LINES_OF_AN_OVERVIEW = 8;
const LINE_END_CHARACTERS = 1;

interface ShownLines {
    readonly lines: readonly string[];
    readonly hidesChildren: boolean;
    readonly cutsLines: boolean;
}

function lineCountUnder(nodes: readonly TextNode[] | undefined): number {
    return (nodes ?? []).reduce((count, node) => count + 1 + lineCountUnder(node.children), NO_LINES);
}

function depthOf(nodes: readonly TextNode[] | undefined): number {
    return nodes === undefined || nodes.length === 0 ? NO_LINES : ONE_LEVEL + Math.max(...nodes.map(node => depthOf(node.children)));
}

function collapsedBelow(node: TextNode, levels: number): TextNode {
    const {text, collapsedText, children} = node;
    if (children === undefined || children.length === 0) return node;
    if (levels <= ONE_LEVEL) return {text: `${collapsedText ?? text} (+${lineCountUnder(children)})`};
    return {text, children: children.map(child => collapsedBelow(child, levels - ONE_LEVEL))};
}

function shownToDepth(nodes: readonly TextNode[], levels: number, limits: TreeLimits): ShownLines {
    const lines = textTreeLines(nodes.map(node => collapsedBelow(node, levels)));
    return {
        lines: lines.map(line => clippedText(line, limits.lineCharacters)),
        hidesChildren: depthOf(nodes) > levels,
        cutsLines: lines.some(line => line.length > limits.lineCharacters),
    };
}

function fits(lines: readonly string[], limits: TreeLimits): boolean {
    return lines.length <= limits.lines && lines.reduce((sum, line) => sum + line.length + LINE_END_CHARACTERS, NO_LINES) <= limits.characters;
}

function cutLines(lines: readonly string[], limits: TreeLimits): string[] {
    const kept: string[] = [];
    let characters = NO_LINES;
    for (const line of lines) {
        characters += line.length + LINE_END_CHARACTERS;
        if (kept.length > NO_LINES && (kept.length >= limits.lines || characters > limits.characters)) break;
        kept.push(line);
    }
    return kept;
}

function noteLine(shown: ShownLines, cutCount: number, narrower: string): string {
    const cut = cutCount === NO_LINES ? [] : [`${countText(cutCount, "more line")} left out`];
    const hidden = shown.hidesChildren ? ["(+n) = n lines inside"] : [];
    const long = shown.cutsLines ? ["long lines are cut"] : [];
    return `… ${[...cut, ...hidden, ...long].join("; ")}; ${narrower}`;
}

export function fittedTreeLines(nodes: readonly TextNode[], narrower: string, limits: TreeLimits = TREE_LIMITS): string[] {
    const deepest = depthOf(nodes);
    let levels = deepest;
    let shown = shownToDepth(nodes, levels, limits);
    while (levels > ONE_LEVEL && !fits(shown.lines, limits)) shown = shownToDepth(nodes, --levels, limits);
    if (levels < deepest && shown.lines.length < MIN_LINES_OF_AN_OVERVIEW) shown = shownToDepth(nodes, levels + ONE_LEVEL, limits);
    const kept = cutLines(shown.lines, limits);
    const cutCount = shown.lines.length - kept.length;
    return cutCount === NO_LINES && !shown.hidesChildren && !shown.cutsLines ? kept : [...kept, noteLine(shown, cutCount, narrower)];
}

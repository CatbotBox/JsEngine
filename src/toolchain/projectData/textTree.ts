import type {CliError} from "../cliArguments";

const INDENT = "  ";
const TOP_DEPTH = 0;
const NO_CHILDREN: readonly TextNode[] = [];

export interface TextNode {
    readonly text: string;
    readonly collapsedText?: string;
    readonly children?: readonly TextNode[];
}

export interface Inspection {
    readonly json: unknown;
    readonly nodes: readonly TextNode[];
    readonly problem?: CliError;
}

export function textNode(text: string, children: readonly TextNode[] = NO_CHILDREN): TextNode {
    return children.length === 0 ? {text} : {text, children};
}

function appendLines(nodes: readonly TextNode[], depth: number, lines: string[]): string[] {
    for (const node of nodes) {
        lines.push(INDENT.repeat(depth) + node.text);
        appendLines(node.children ?? NO_CHILDREN, depth + 1, lines);
    }
    return lines;
}

export function textTreeLines(nodes: readonly TextNode[]): string[] {
    return appendLines(nodes, TOP_DEPTH, []);
}

export function jsonText(value: unknown): string {
    return JSON.stringify(value);
}

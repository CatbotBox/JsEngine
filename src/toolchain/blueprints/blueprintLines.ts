import {GENERATED_INDENT} from "../generate/generatedModule";

export interface SourceLine {
    readonly text: string;
    readonly nodeId?: string;
}

export interface BlueprintLineRange {
    readonly nodeId: string;
    readonly firstLine: number;
    readonly lastLine: number;
}

const FIRST_LINE = 1;

export class BlueprintLines {
    private readonly written: SourceLine[] = [];
    private depth = 0;

    public get lines(): readonly SourceLine[] {
        return this.written;
    }

    public line(text: string, nodeId?: string): void {
        const indented = text === "" ? text : GENERATED_INDENT.repeat(this.depth) + text;
        this.written.push(nodeId === undefined ? {text: indented} : {text: indented, nodeId});
    }

    public indented(body: () => void): void {
        this.depth++;
        try {
            body();
        } finally {
            this.depth--;
        }
    }

    public append(lines: readonly SourceLine[]): void {
        for (const each of lines) this.line(each.text, each.nodeId);
    }
}

export function plainLines(texts: readonly string[]): SourceLine[] {
    return texts.map(text => ({text}));
}

export function nodeMapOf(lines: readonly SourceLine[]): BlueprintLineRange[] {
    const ranges: BlueprintLineRange[] = [];
    let open: BlueprintLineRange | undefined;
    lines.forEach((line, index) => {
        const lineNumber = index + FIRST_LINE;
        if (open !== undefined && open.nodeId === line.nodeId) {
            open = {...open, lastLine: lineNumber};
            return;
        }
        if (open !== undefined) ranges.push(open);
        open = line.nodeId === undefined ? undefined : {nodeId: line.nodeId, firstLine: lineNumber, lastLine: lineNumber};
    });
    if (open !== undefined) ranges.push(open);
    return ranges;
}

export function nodeAtLine(nodeMap: readonly BlueprintLineRange[], line: number): string | undefined {
    return nodeMap.find(range => range.firstLine <= line && line <= range.lastLine)?.nodeId;
}

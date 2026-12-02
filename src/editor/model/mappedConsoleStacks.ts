import {rewriteStack} from "./sourceMaps";
import type {StackLine} from "./sourceMaps";
import type {StackMapper} from "./stackMapper";

function unmappedLines(stack: string): StackLine[] {
    return rewriteStack(stack, () => undefined);
}

export class MappedConsoleStacks {
    private readonly known = new Map<string, readonly StackLine[]>();
    private readonly pending = new Set<string>();
    private mappedCount = 0;

    public get mapped(): number {
        return this.mappedCount;
    }

    public linesOf(stack: string, mapperOrNone: StackMapper | undefined): readonly StackLine[] {
        const known = this.known.get(stack);
        if (known !== undefined) return known;
        if (mapperOrNone !== undefined) this.request(stack, mapperOrNone);
        return unmappedLines(stack);
    }

    public keepOnly(stacks: ReadonlySet<string>): void {
        for (const stack of this.known.keys()) {
            if (!stacks.has(stack)) this.known.delete(stack);
        }
        for (const stack of this.pending) {
            if (!stacks.has(stack)) this.pending.delete(stack);
        }
    }

    private request(stack: string, mapper: StackMapper): void {
        if (this.pending.has(stack)) return;
        this.pending.add(stack);
        mapper.mapStack(stack).then(lines => this.resolve(stack, lines), () => this.resolve(stack, unmappedLines(stack)));
    }

    private resolve(stack: string, lines: readonly StackLine[]): void {
        if (!this.pending.delete(stack)) return;
        this.known.set(stack, lines);
        this.mappedCount++;
    }
}

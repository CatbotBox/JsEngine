import {describe, expect, test} from "../../engine/testing/harness";
import {MappedConsoleStacks} from "./mappedConsoleStacks";
import type {StackLine} from "./sourceMaps";
import type {StackMapper} from "./stackMapper";

const STACK = "Error: boom\n    at tick (worker.js:1:1)";
const OTHER_STACK = "Error: other\n    at run (worker.js:2:1)";
const MAPPED: readonly StackLine[] = [{text: "Error: boom", bundleFrame: undefined}, {text: "    at tick (scripts/game.ts:3:1)", bundleFrame: "    at tick (worker.js:1:1)"}];

class ManualStackMapper implements StackMapper {
    public readonly requested: string[] = [];
    private readonly answers: {resolve: (lines: readonly StackLine[]) => void, reject: (error: Error) => void}[] = [];

    public mapStack(stack: string): Promise<readonly StackLine[]> {
        this.requested.push(stack);
        return new Promise((resolve, reject) => this.answers.push({resolve, reject}));
    }

    public answer(lines: readonly StackLine[]): void {
        this.answers.shift()!.resolve(lines);
    }

    public fail(): void {
        this.answers.shift()!.reject(new Error("no source map"));
    }
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

function texts(lines: readonly StackLine[]): string[] {
    return lines.map(line => line.text);
}

describe("mapped console stacks", () => {
    test("a stack shows unmapped until its one mapping request answers, then mapped, and each answer counts", async () => {
        const stacks = new MappedConsoleStacks();
        const mapper = new ManualStackMapper();
        expect(texts(stacks.linesOf(STACK, mapper))).toEqual(STACK.split("\n"));
        stacks.linesOf(STACK, mapper);
        expect(mapper.requested).toEqual([STACK]);
        mapper.answer(MAPPED);
        await settled();
        expect([stacks.mapped, stacks.linesOf(STACK, mapper)]).toEqual([1, MAPPED]);
    });

    test("without a mapper the lines stay unmapped and nothing is requested", () => {
        const stacks = new MappedConsoleStacks();
        expect(texts(stacks.linesOf(STACK, undefined))).toEqual(STACK.split("\n"));
        expect(stacks.mapped).toBe(0);
    });

    test("a failed mapping settles on the unmapped lines, and stacks no longer shown are forgotten, answers in flight included", async () => {
        const stacks = new MappedConsoleStacks();
        const mapper = new ManualStackMapper();
        stacks.linesOf(STACK, mapper);
        stacks.linesOf(OTHER_STACK, mapper);
        mapper.fail();
        stacks.keepOnly(new Set([STACK]));
        mapper.answer(MAPPED);
        await settled();
        expect(stacks.mapped).toBe(1);
        expect(texts(stacks.linesOf(STACK, mapper))).toEqual(STACK.split("\n"));
        stacks.linesOf(OTHER_STACK, mapper);
        expect(mapper.requested).toEqual([STACK, OTHER_STACK, OTHER_STACK]);
    });
});

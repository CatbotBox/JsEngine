import {describe, expect, test} from "@jsengine/engine/testing";
import {ArenaBlocks} from "./arenaBlocks";
import {layoutSeedOf} from "./look/arenaImages";

type Block = readonly [centerX: number, centerY: number, halfX: number, halfY: number];

const BLOCKS: readonly Block[] = [[4, 0, 1, 1], [-6, 2, 1, 3], [4, -5, 1, 1], [-6, 2, 1, 4], [0, 0, 2, 1]];

function arenaOf(blocks: readonly Block[]): ArenaBlocks {
    const arena = new ArenaBlocks();
    for (const block of blocks) arena.add(...block);
    return arena;
}

function cornersOf(arena: ArenaBlocks): number[][] {
    return Array.from({length: arena.count}, (_, block) => [arena.minXAt(block), arena.minYAt(block), arena.maxXAt(block), arena.maxYAt(block)]);
}

describe("the arena's blocks", () => {
    test("have the same order and look whatever order they arrive in", () => {
        const arena = arenaOf(BLOCKS);
        expect(cornersOf(arena)).toEqual([[-7, -2, -5, 6], [-7, -1, -5, 5], [-2, -1, 2, 1], [3, -6, 5, -4], [3, -1, 5, 1]]);
        for (const other of [arenaOf([...BLOCKS].reverse()), arenaOf([...BLOCKS.slice(2), ...BLOCKS.slice(0, 2)])]) {
            expect([cornersOf(other), layoutSeedOf(other), other.layoutKey()]).toEqual([cornersOf(arena), layoutSeedOf(arena), arena.layoutKey()]);
        }
    });
});

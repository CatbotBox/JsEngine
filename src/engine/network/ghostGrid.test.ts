import {describe, expect, test} from "../testing/harness";
import {Dice} from "../testing/dice";
import type {Entity} from "../core";
import {GhostGrid} from "./ghostGrid";
import {GhostMarks, NO_MARK} from "./ghostMarks";
import {isGhostRelevant, relevancyExitRadiusOf, ViewpointPosition} from "./ghostRelevancy";
import {ReplicationLayout} from "./replicationLayout";
import {ServerGhost} from "./serverGhost";

const SNAPSHOT = 1;
const SEED = 11;
const ROUNDS = 200;
const GHOSTS = 400;
const STRANGER = 1;
const KNOWN = true;
const LAYOUT = new ReplicationLayout([]);
const RADII = [0.001, 3.3, 10, 24, 1e6];
const SPECIAL_UNITS = [0, -0, 1e30, -1e30, 3e38, 2 ** 40, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN];

function marksIn(marks: GhostMarks): number[] {
    const found: number[] = [];
    for (let index = marks.firstFrom(0); index !== NO_MARK; index = marks.firstFrom(index + 1)) found.push(index);
    return found;
}

describe("GhostMarks", () => {
    test("lists the marked ghosts in order, each once, also at the borders of its words", () => {
        const marks = new GhostMarks();
        for (const [count, marked] of [[0, []], [1, [0]], [32, [0, 31]], [33, [32]], [200, [0, 31, 32, 63, 64, 199]], [40, []]] as const) {
            marks.clear(count);
            for (const index of [...marked].reverse()) marks.mark(index);
            for (const index of marked) marks.mark(index);
            expect(marksIn(marks)).toEqual([...marked]);
        }
    });
});

describe("GhostGrid", () => {
    test("marks every ghost a known one could be relevant as, at the edges of the radius, far out and at places that are no numbers", () => {
        const dice = new Dice(SEED), grid = new GhostGrid(), marks = new GhostMarks(), viewpoint = new ViewpointPosition();
        let relevant = 0, skipped = 0;
        for (let round = 0; round < ROUNDS; round++) {
            const radius = dice.pick(RADII), exit = relevancyExitRadiusOf(radius);
            const coordinate = (): number => Math.fround(dice.chance(0.1) ? dice.pick(SPECIAL_UNITS) : dice.signedUpTo(1000) / 100 * radius);
            viewpoint.placeAt(coordinate(), coordinate(), coordinate());
            const ghosts = Array.from({length: GHOSTS}, (_, index) => {
                const ghost = new ServerGhost(index + 1, index as unknown as Entity, "", 0, LAYOUT), edge = dice.pick([exit, -exit, radius, -radius]), axis = dice.below(6);
                const near = [0, 1, 2].map(each => Math.fround([viewpoint.x, viewpoint.y, viewpoint.z][each] + (each === axis ? edge : 0)));
                const [x, y, z] = axis < 3 ? near : [coordinate(), coordinate(), coordinate()];
                ghost.gatherRelevance(1, dice.chance(0.02));
                if (!dice.chance(0.02)) ghost.placeAt(x, y, z, SNAPSHOT);
                return ghost;
            });
            grid.fill(ghosts, radius, SNAPSHOT);
            marks.clear(GHOSTS);
            grid.markPossiblyRelevant(viewpoint, STRANGER, marks);
            const marked = new Set(marksIn(marks));
            const missed = ghosts.filter((ghost, index) => isGhostRelevant(ghost, viewpoint, radius, KNOWN, SNAPSHOT) && !marked.has(index));
            expect(missed.length).toBe(0);
            relevant += marked.size;
            skipped += GHOSTS - marked.size;
        }
        expect(relevant).toBeGreaterThan(0);
        expect(skipped).toBeGreaterThan(0);
    });
});
